<?php
/**
 * Elementor Free v3.x adapter (version-sensitive internals isolated here).
 *
 * Uses documented post meta keys and widget types available in Elementor Free.
 * Does NOT wrap the whole page in an HTML widget.
 *
 * Live editability / save-event fidelity MUST be verified on a disposable WP install.
 *
 * @package AIWP_Elementor_Bridge
 */

declare(strict_types=1);

namespace AIWP\ElementorBridge\Adapters;

use WP_Error;

final class Elementor_Adapter_V3 implements Elementor_Adapter_Interface {
	public const META_DATA           = '_elementor_data';
	public const META_EDIT_MODE      = '_elementor_edit_mode';
	public const META_VERSION        = '_elementor_version';
	public const META_PLATFORM_IDS   = '_aiwp_platform_component_ids';
	public const META_PLATFORM_HASH  = '_aiwp_content_hash';

	public function get_name(): string {
		return 'elementor-v3-free';
	}

	public function supports_environment(): bool {
		if ( ! class_exists( '\Elementor\Plugin' ) ) {
			return false;
		}
		if ( ! defined( 'ELEMENTOR_VERSION' ) ) {
			return true;
		}
		// Target Elementor 3.x Free. Exact widget field names can vary by minor version.
		return version_compare( (string) ELEMENTOR_VERSION, '3.0.0', '>=' );
	}

	public function convert_page_root( array $root, array $assets ): array {
		$warnings = array();
		$id_map   = array();
		$element  = $this->map_component( $root, $assets, $warnings, $id_map );

		return array(
			'elements' => array( $element ),
			'warnings' => $warnings,
			'id_map'   => $id_map,
		);
	}

	public function apply_to_post( int $post_id, array $elements ) {
		if ( $post_id <= 0 ) {
			return new WP_Error( 'aiwp_eb_invalid_post', 'Invalid post ID.', array( 'status' => 400 ) );
		}

		$json = wp_json_encode( $elements );
		if ( false === $json ) {
			return new WP_Error( 'aiwp_eb_encode_failed', 'Failed to encode Elementor data.', array( 'status' => 500 ) );
		}

		update_post_meta( $post_id, self::META_DATA, wp_slash( $json ) );
		update_post_meta( $post_id, self::META_EDIT_MODE, 'builder' );
		update_post_meta( $post_id, '_elementor_template_type', 'wp-page' );
		update_post_meta( $post_id, '_elementor_page_settings', array() );

		if ( defined( 'ELEMENTOR_VERSION' ) ) {
			update_post_meta( $post_id, self::META_VERSION, ELEMENTOR_VERSION );
		}

		// Prefer Elementor's document API when available (documented extension point).
		if ( class_exists( '\Elementor\Plugin' ) ) {
			$documents = \Elementor\Plugin::$instance->documents ?? null;
			if ( $documents && method_exists( $documents, 'get' ) ) {
				$document = $documents->get( $post_id );
				if ( $document && method_exists( $document, 'save' ) ) {
					// Some versions accept structured data via save(); keep meta write as source of truth for PoC.
					$document->save( array( 'elements' => $elements ) );
				}
			}
		}

		return true;
	}

	public function export_snapshot( int $post_id ) {
		$raw = get_post_meta( $post_id, self::META_DATA, true );
		if ( ! is_string( $raw ) || '' === $raw ) {
			return new WP_Error( 'aiwp_eb_no_elementor_data', 'No Elementor data on post.', array( 'status' => 404 ) );
		}

		$decoded = json_decode( $raw, true );
		if ( ! is_array( $decoded ) ) {
			return new WP_Error( 'aiwp_eb_corrupt_elementor_data', 'Elementor data is not valid JSON.', array( 'status' => 500 ) );
		}

		$id_map = get_post_meta( $post_id, self::META_PLATFORM_IDS, true );
		if ( ! is_array( $id_map ) ) {
			$id_map = array();
		}

		$hash = hash( 'sha256', $this->canonical_json( $decoded ) );

		return array(
			'snapshotVersion'   => '0.1.0-poc',
			'adapter'           => $this->get_name(),
			'sourcePostId'      => $post_id,
			'exportedAt'        => gmdate( 'c' ),
			'elementorVersion'  => defined( 'ELEMENTOR_VERSION' ) ? ELEMENTOR_VERSION : null,
			'contentHash'       => $hash,
			'platformIdMap'     => $id_map,
			'elementorData'     => $decoded,
		);
	}

	public function restore_snapshot( int $post_id, array $snapshot ) {
		$elements = $snapshot['elementorData'] ?? null;
		if ( ! is_array( $elements ) ) {
			return new WP_Error( 'aiwp_eb_invalid_snapshot', 'Snapshot missing elementorData.', array( 'status' => 400 ) );
		}

		$result = $this->apply_to_post( $post_id, $elements );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		if ( ! empty( $snapshot['platformIdMap'] ) && is_array( $snapshot['platformIdMap'] ) ) {
			update_post_meta( $post_id, self::META_PLATFORM_IDS, $snapshot['platformIdMap'] );
		}

		if ( ! empty( $snapshot['contentHash'] ) && is_string( $snapshot['contentHash'] ) ) {
			update_post_meta( $post_id, self::META_PLATFORM_HASH, $snapshot['contentHash'] );
		}

		return true;
	}

	/**
	 * @param array<string,mixed>                $component Component.
	 * @param array<string,array<string,mixed>>  $assets    Assets.
	 * @param array<int,string>                  $warnings  Warnings collector.
	 * @param array<string,string>               $id_map    Platform id => Elementor id.
	 * @return array<string,mixed>
	 */
	private function map_component( array $component, array $assets, array &$warnings, array &$id_map ): array {
		$platform_id = (string) $component['id'];
		$el_id       = $this->elementor_id_from_platform( $platform_id );
		$id_map[ $platform_id ] = $el_id;

		$type  = (string) $component['type'];
		$props = is_array( $component['props'] ?? null ) ? $component['props'] : array();

		switch ( $type ) {
			case 'container':
				$children = array();
				foreach ( ( $component['children'] ?? array() ) as $child ) {
					if ( is_array( $child ) ) {
						$children[] = $this->map_component( $child, $assets, $warnings, $id_map );
					}
				}
				return array(
					'id'       => $el_id,
					'elType'   => 'container',
					'isInner'  => false,
					'settings' => array(
						'flex_direction' => (string) ( $props['flexDirection'] ?? 'column' ),
						'aiwp_platform_id' => $platform_id,
					),
					'elements' => $children,
				);

			case 'heading':
				$level = (int) ( $props['level'] ?? 2 );
				$level = max( 1, min( 6, $level ) );
				return array(
					'id'         => $el_id,
					'elType'     => 'widget',
					'widgetType' => 'heading',
					'settings'   => array(
						'title'            => (string) ( $props['text'] ?? '' ),
						'header_size'      => 'h' . $level,
						'aiwp_platform_id' => $platform_id,
					),
					'elements'   => array(),
				);

			case 'text':
				return array(
					'id'         => $el_id,
					'elType'     => 'widget',
					'widgetType' => 'text-editor',
					'settings'   => array(
						'editor'           => wp_kses_post( (string) ( $props['text'] ?? '' ) ),
						'aiwp_platform_id' => $platform_id,
					),
					'elements'   => array(),
				);

			case 'image':
				$asset_id = (string) ( $props['assetId'] ?? '' );
				$asset    = $assets[ $asset_id ] ?? null;
				$url      = is_array( $asset ) ? (string) ( $asset['url'] ?? '' ) : '';
				$alt      = is_array( $asset ) ? (string) ( $asset['alt'] ?? ( $props['alt'] ?? '' ) ) : (string) ( $props['alt'] ?? '' );
				if ( '' === $url ) {
					$warnings[] = sprintf( 'Image component "%s" missing resolvable asset URL.', $platform_id );
				}
				return array(
					'id'         => $el_id,
					'elType'     => 'widget',
					'widgetType' => 'image',
					'settings'   => array(
						'image'            => array(
							'url' => esc_url_raw( $url ),
							'id'  => '',
							'alt' => $alt,
						),
						'aiwp_platform_id' => $platform_id,
					),
					'elements'   => array(),
				);

			case 'button':
				return array(
					'id'         => $el_id,
					'elType'     => 'widget',
					'widgetType' => 'button',
					'settings'   => array(
						'text'             => (string) ( $props['label'] ?? 'Button' ),
						'link'             => array(
							'url'         => esc_url_raw( (string) ( $props['url'] ?? '#' ) ),
							'is_external' => ! empty( $props['openInNewTab'] ) ? 'on' : '',
							'nofollow'    => '',
						),
						'aiwp_platform_id' => $platform_id,
					),
					'elements'   => array(),
				);

			default:
				$warnings[] = sprintf( 'Skipped unsupported type "%s" (%s).', $type, $platform_id );
				return array(
					'id'       => $el_id,
					'elType'   => 'container',
					'settings' => array( 'aiwp_platform_id' => $platform_id ),
					'elements' => array(),
				);
		}
	}

	private function elementor_id_from_platform( string $platform_id ): string {
		// Elementor IDs are typically 7-char hex. Derive stably from platform id.
		return substr( md5( 'aiwp:' . $platform_id ), 0, 7 );
	}

	/**
	 * @param mixed $value Value to encode.
	 */
	private function canonical_json( $value ): string {
		return wp_json_encode( $value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ) ?: '';
	}
}
