<?php
/**
 * Capture supported Elementor save events → platform webhook.
 * Loop-safe: skips when platform apply set a suppress token.
 * Not universal bidirectional Elementor compatibility.
 *
 * @package AIWP_WP_Integration
 */

declare(strict_types=1);

namespace AIWP\WPIntegration;

use AIWP\WPIntegration\Adapters\Elementor_Adapter_Production;

final class Change_Capture {
	public const META_BASE_VERSION   = '_aiwp_base_version_id';
	public const META_SUPPRESS_TOKEN = '_aiwp_sync_suppress_token';
	public const TRANSIENT_SUPPRESS  = 'aiwp_wp_suppress_sync_';

	public static function register_hooks(): void {
		add_action( 'elementor/document/after_save', array( self::class, 'on_document_save' ), 20, 2 );
	}

	/**
	 * @param \Elementor\Core\Base\Document $document Document.
	 * @param array<string,mixed>           $data     Save data.
	 */
	public static function on_document_save( $document, $data ): void {
		if ( ! is_object( $document ) || ! method_exists( $document, 'get_main_id' ) ) {
			return;
		}
		$post_id = (int) $document->get_main_id();
		if ( $post_id <= 0 ) {
			return;
		}

		$website_id = (string) get_post_meta( $post_id, Elementor_Adapter_Production::META_WEBSITE_ID, true );
		if ( '' === $website_id ) {
			// Not an AIWP-managed page.
			return;
		}

		if ( self::is_suppressed( $post_id ) ) {
			return;
		}

		$identity = Site_Identity::get();
		if ( '' === $identity['site_key'] || '' === $identity['project_id'] ) {
			return;
		}

		$adapter  = new Elementor_Adapter_Production();
		$snapshot = $adapter->export_snapshot( $post_id );
		if ( is_wp_error( $snapshot ) ) {
			return;
		}

		$base_version = (string) get_post_meta( $post_id, self::META_BASE_VERSION, true );
		if ( '' === $base_version ) {
			$base_version = (string) get_post_meta( $post_id, '_aiwp_content_hash', true );
			// Prefer UUID base version; if missing, skip to avoid bad OCC.
			if ( ! preg_match( '/^[0-9a-f-]{36}$/i', $base_version ) ) {
				return;
			}
		}

		$user = wp_get_current_user();
		$body = array(
			'siteId'         => $identity['site_key'],
			'projectId'      => $identity['project_id'],
			'websiteId'      => $identity['website_id'] !== '' ? $identity['website_id'] : $website_id,
			'baseVersionId'  => $base_version,
			'contentHash'    => $snapshot['contentHash'] ?? null,
			'components'     => self::extract_supported_components( $snapshot['elementorData'] ?? array() ),
			'elementorData'  => $snapshot['elementorData'] ?? array(),
			'platformIdMap'  => $snapshot['platformIdMap'] ?? array(),
			'editorIdentity' => array(
				'source'      => 'elementor',
				'wpUserId'    => $user ? (int) $user->ID : null,
				'wpUserLogin' => $user ? (string) $user->user_login : null,
				'siteKey'     => $identity['site_key'],
			),
			'idempotencyKey' => self::idempotency_key( $post_id, (string) ( $snapshot['contentHash'] ?? '' ) ),
			'suppressToken'  => get_post_meta( $post_id, self::META_SUPPRESS_TOKEN, true ) ?: null,
		);

		self::dispatch_signed_webhook( $body );
	}

	/**
	 * Platform apply should set suppress before writing Elementor data.
	 */
	public static function arm_suppress( int $post_id, string $token, int $ttl_seconds = 120 ): void {
		update_post_meta( $post_id, self::META_SUPPRESS_TOKEN, $token );
		set_transient( self::TRANSIENT_SUPPRESS . $post_id, $token, max( 30, $ttl_seconds ) );
	}

	public static function set_base_version( int $post_id, string $version_id ): void {
		update_post_meta( $post_id, self::META_BASE_VERSION, $version_id );
	}

	private static function is_suppressed( int $post_id ): bool {
		$token = get_transient( self::TRANSIENT_SUPPRESS . $post_id );
		if ( is_string( $token ) && '' !== $token ) {
			return true;
		}
		return false;
	}

	/**
	 * @param array<int,mixed> $elements Elementor tree.
	 * @return array<int,array{id:string,type:string,data:array<string,mixed>}>
	 */
	private static function extract_supported_components( array $elements ): array {
		$out = array();
		$walk = function ( array $nodes ) use ( &$walk, &$out ): void {
			foreach ( $nodes as $node ) {
				if ( ! is_array( $node ) ) {
					continue;
				}
				$settings = is_array( $node['settings'] ?? null ) ? $node['settings'] : array();
				$pid      = isset( $settings['aiwp_platform_id'] ) ? (string) $settings['aiwp_platform_id'] : '';
				if ( '' !== $pid ) {
					$type = (string) ( $settings['aiwp_composite'] ?? $node['widgetType'] ?? $node['elType'] ?? 'unknown' );
					$out[] = array(
						'id'   => $pid,
						'type' => $type,
						'data' => $settings,
					);
				}
				if ( ! empty( $node['elements'] ) && is_array( $node['elements'] ) ) {
					$walk( $node['elements'] );
				}
			}
		};
		$walk( $elements );
		return $out;
	}

	private static function idempotency_key( int $post_id, string $hash ): string {
		$bucket = (string) floor( time() / 30 );
		return 'el-save-' . $post_id . '-' . substr( hash( 'sha256', $hash . '|' . $bucket ), 0, 24 );
	}

	/**
	 * @param array<string,mixed> $body Payload.
	 */
	private static function dispatch_signed_webhook( array $body ): void {
		$endpoint = defined( 'AIWP_WP_PLATFORM_WEBHOOK_URL' )
			? (string) AIWP_WP_PLATFORM_WEBHOOK_URL
			: '';
		if ( '' === $endpoint ) {
			$endpoint = (string) get_option( 'aiwp_wp_platform_webhook_url', '' );
		}
		if ( '' === $endpoint ) {
			return;
		}

		$secret = defined( 'AIWP_WP_HMAC_SECRET' ) ? (string) AIWP_WP_HMAC_SECRET : '';
		if ( '' === $secret ) {
			return;
		}

		$raw       = wp_json_encode( $body );
		if ( false === $raw ) {
			return;
		}
		$timestamp = gmdate( 'c' );
		$signature = hash_hmac( 'sha256', $timestamp . '.' . $raw, $secret );

		wp_remote_post(
			$endpoint,
			array(
				'timeout' => 8,
				'headers' => array(
					'Content-Type'         => 'application/json',
					'x-aiwp-timestamp'     => $timestamp,
					'x-aiwp-signature'     => $signature,
					'x-aiwp-correlation-id'=> (string) ( $body['idempotencyKey'] ?? '' ),
				),
				'body'    => $raw,
			)
		);
	}
}
