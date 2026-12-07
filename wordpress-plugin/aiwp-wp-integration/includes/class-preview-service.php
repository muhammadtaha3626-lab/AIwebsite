<?php
/**
 * Preview generation for draft/staging pages.
 *
 * @package AIWP_WP_Integration
 */

declare(strict_types=1);

namespace AIWP\WPIntegration;

use WP_Error;

final class Preview_Service {
	/**
	 * @return array<string,mixed>|WP_Error
	 */
	public function preview_for_post( int $post_id ) {
		$post = get_post( $post_id );
		if ( ! $post || 'page' !== $post->post_type ) {
			return new WP_Error( 'aiwp_wp_preview_missing', 'Page not found.', array( 'status' => 404 ) );
		}

		// Drafts: use preview link; never force publish.
		$preview = get_preview_post_link( $post_id );
		$public  = get_permalink( $post_id );
		$elementor = admin_url( 'post.php?post=' . $post_id . '&action=elementor' );

		return array(
			'postId'       => $post_id,
			'status'       => $post->post_status,
			'previewUrl'   => is_string( $preview ) ? $preview : null,
			'permalink'    => is_string( $public ) ? $public : null,
			'elementorUrl' => $elementor,
			'editUrl'      => get_edit_post_link( $post_id, 'raw' ),
			'note'         => 'Generation targets draft/staging only. Native Elementor editing must be verified manually on disposable staging.',
			'liveNativeEditTest' => 'pending_manual',
		);
	}
}
