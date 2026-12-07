<?php
/**
 * Snapshot export/restore for Elementor PoC pages.
 *
 * @package AIWP_Elementor_Bridge
 */

declare(strict_types=1);

namespace AIWP\ElementorBridge;

use AIWP\ElementorBridge\Adapters\Elementor_Adapter_V3;
use WP_Error;

final class Snapshot_Service {
	/**
	 * @return array<string,mixed>|WP_Error
	 */
	public function export( int $post_id ) {
		$adapter = ( new Website_Importer() )->resolve_adapter();
		if ( is_wp_error( $adapter ) ) {
			return $adapter;
		}
		return $adapter->export_snapshot( $post_id );
	}

	/**
	 * Restore snapshot onto a new draft page.
	 *
	 * @param array<string,mixed> $snapshot Snapshot payload.
	 * @return array<string,mixed>|WP_Error
	 */
	public function restore_to_new_draft( array $snapshot, string $title = 'AIWP PoC Restored' ) {
		$adapter = ( new Website_Importer() )->resolve_adapter();
		if ( is_wp_error( $adapter ) ) {
			return $adapter;
		}

		$post_id = wp_insert_post(
			array(
				'post_type'   => 'page',
				'post_status' => 'draft',
				'post_title'  => sanitize_text_field( $title ),
				'post_content'=> '',
			),
			true
		);

		if ( is_wp_error( $post_id ) ) {
			return $post_id;
		}

		$result = $adapter->restore_snapshot( (int) $post_id, $snapshot );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return array(
			'postId'       => (int) $post_id,
			'editUrl'      => get_edit_post_link( (int) $post_id, 'raw' ),
			'elementorUrl' => admin_url( 'post.php?post=' . (int) $post_id . '&action=elementor' ),
			'adapter'      => $adapter->get_name(),
			'contentHash'  => $snapshot['contentHash'] ?? get_post_meta( (int) $post_id, Elementor_Adapter_V3::META_PLATFORM_HASH, true ),
			'liveValidation' => 'pending_manual',
		);
	}
}
