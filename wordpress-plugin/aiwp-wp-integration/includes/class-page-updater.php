<?php
/**
 * Draft page updates (never silent production publish).
 *
 * @package AIWP_WP_Integration
 */

declare(strict_types=1);

namespace AIWP\WPIntegration;

use AIWP\WPIntegration\Adapters\Elementor_Adapter_Production;
use WP_Error;

final class Page_Updater {
	/**
	 * @param array<string,mixed> $document Partial or full website JSON for one page.
	 * @param array<string,mixed> $context  Context.
	 * @return array<string,mixed>|WP_Error
	 */
	public function update_draft_page( int $post_id, array $document, array $context ) {
		$post = get_post( $post_id );
		if ( ! $post || 'page' !== $post->post_type ) {
			return new WP_Error( 'aiwp_wp_page_missing', 'Page not found.', array( 'status' => 404 ) );
		}
		if ( 'publish' === $post->post_status ) {
			// Force draft before applying AI updates — generation targets staging/draft only.
			wp_update_post(
				array(
					'ID'          => $post_id,
					'post_status' => 'draft',
				)
			);
		}

		$client_id  = (string) ( $context['client_id'] ?? '' );
		$project_id = (string) ( $context['project_id'] ?? '' );
		$stored_client = (string) get_post_meta( $post_id, Elementor_Adapter_Production::META_CLIENT_ID, true );
		$stored_project = (string) get_post_meta( $post_id, Elementor_Adapter_Production::META_PROJECT_ID, true );

		if ( '' !== $stored_client && ! hash_equals( $stored_client, $client_id ) ) {
			return new WP_Error( 'aiwp_wp_client_mismatch', 'Cross-client page update blocked.', array( 'status' => 403 ) );
		}
		if ( '' !== $stored_project && ! hash_equals( $stored_project, $project_id ) ) {
			return new WP_Error( 'aiwp_wp_project_mismatch', 'Cross-project page update blocked.', array( 'status' => 403 ) );
		}

		$match = Site_Identity::assert_matches( $client_id, $project_id, null );
		if ( is_wp_error( $match ) ) {
			return $match;
		}

		$adapter = new Elementor_Adapter_Production();
		$assets  = array();
		foreach ( ( $document['assetReferences'] ?? $document['assets'] ?? array() ) as $asset ) {
			if ( is_array( $asset ) && ! empty( $asset['id'] ) ) {
				$assets[ (string) $asset['id'] ] = $asset;
			}
		}

		$page_tree = $document['pageTree'] ?? null;
		if ( ! is_array( $page_tree ) ) {
			return new WP_Error( 'aiwp_wp_page_tree', 'pageTree required for updates.', array( 'status' => 400 ) );
		}

		$converted = $adapter->convert_page( $page_tree, $assets );
		$apply     = $adapter->apply_to_post( $post_id, $converted['elements'] );
		if ( is_wp_error( $apply ) ) {
			return $apply;
		}

		update_post_meta( $post_id, Elementor_Adapter_Production::META_PLATFORM_IDS, $converted['id_map'] );
		$hash = hash( 'sha256', wp_json_encode( $converted['elements'] ) ?: '' );
		update_post_meta( $post_id, Elementor_Adapter_Production::META_PLATFORM_HASH, $hash );

		$base_version = (string) ( $payload['website_version_id'] ?? $payload['baseVersionId'] ?? '' );
		if ( '' !== $base_version ) {
			Change_Capture::set_base_version( $post_id, $base_version );
		}
		if ( ! empty( $payload['suppressToken'] ) && is_string( $payload['suppressToken'] ) ) {
			Change_Capture::arm_suppress( $post_id, $payload['suppressToken'], 180 );
		}

		return array(
			'postId'       => $post_id,
			'status'       => 'draft',
			'warnings'     => $converted['warnings'],
			'contentHash'  => $hash,
			'elementorUrl' => admin_url( 'post.php?post=' . $post_id . '&action=elementor' ),
		);
	}
}
