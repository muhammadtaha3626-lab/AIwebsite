<?php
/**
 * Media asset mapping into the WordPress media library (staging drafts).
 *
 * @package AIWP_WP_Integration
 */

declare(strict_types=1);

namespace AIWP\WPIntegration;

use WP_Error;

final class Asset_Mapper {
	/**
	 * @param array<int,array<string,mixed>> $asset_references Asset refs from website JSON.
	 * @return array{assets:array<string,array<string,mixed>>,warnings:array<int,string>}|WP_Error
	 */
	public function map_assets( array $asset_references ) {
		if ( ! current_user_can( 'upload_files' ) && '' === Auth::configured_secret() ) {
			return new WP_Error(
				'aiwp_wp_upload_cap',
				'upload_files capability required for media mapping.',
				array( 'status' => 403 )
			);
		}

		$mapped   = array();
		$warnings = array();

		foreach ( $asset_references as $asset ) {
			if ( ! is_array( $asset ) || empty( $asset['id'] ) ) {
				continue;
			}
			$id  = (string) $asset['id'];
			$url = (string) ( $asset['url'] ?? '' );
			$entry = array(
				'id'             => $id,
				'url'            => $url,
				'alt'            => (string) ( $asset['alt'] ?? '' ),
				'wpAttachmentId' => '',
			);

			if ( '' === $url ) {
				$warnings[] = sprintf( 'Asset "%s" has no URL; left unmapped.', $id );
				$mapped[ $id ] = $entry;
				continue;
			}

			// Sideload only http(s) URLs; never execute remote content as PHP.
			if ( ! preg_match( '#^https?://#i', $url ) ) {
				$warnings[] = sprintf( 'Asset "%s" URL rejected (non-http).', $id );
				$mapped[ $id ] = $entry;
				continue;
			}

			require_once ABSPATH . 'wp-admin/includes/file.php';
			require_once ABSPATH . 'wp-admin/includes/media.php';
			require_once ABSPATH . 'wp-admin/includes/image.php';

			$attachment_id = media_sideload_image( $url, 0, (string) ( $asset['alt'] ?? $id ), 'id' );
			if ( is_wp_error( $attachment_id ) ) {
				$warnings[] = sprintf(
					'Asset "%s" sideload failed: %s — using remote URL reference.',
					$id,
					$attachment_id->get_error_message()
				);
				$mapped[ $id ] = $entry;
				continue;
			}

			$entry['wpAttachmentId'] = (string) $attachment_id;
			$local                   = wp_get_attachment_url( (int) $attachment_id );
			if ( is_string( $local ) && '' !== $local ) {
				$entry['url'] = $local;
			}
			$mapped[ $id ] = $entry;
		}

		return array(
			'assets'   => $mapped,
			'warnings' => $warnings,
		);
	}
}
