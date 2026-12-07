<?php
/**
 * Page / website snapshot export.
 *
 * @package AIWP_WP_Integration
 */

declare(strict_types=1);

namespace AIWP\WPIntegration;

use AIWP\WPIntegration\Adapters\Elementor_Adapter_Production;
use WP_Error;

final class Snapshot_Service {
	/**
	 * @return array<string,mixed>|WP_Error
	 */
	public function export_page( int $post_id ) {
		$adapter = new Elementor_Adapter_Production();
		return $adapter->export_snapshot( $post_id );
	}

	/**
	 * Export all AIWP-tagged draft pages for the associated website.
	 *
	 * @return array<string,mixed>|WP_Error
	 */
	public function export_website_snapshot( string $website_id ) {
		$query = new \WP_Query(
			array(
				'post_type'      => 'page',
				'post_status'    => array( 'draft', 'pending', 'private', 'publish' ),
				'posts_per_page' => 100,
				'meta_key'       => Elementor_Adapter_Production::META_WEBSITE_ID,
				'meta_value'     => $website_id,
			)
		);

		$pages   = array();
		$adapter = new Elementor_Adapter_Production();
		foreach ( $query->posts as $post ) {
			$snap = $adapter->export_snapshot( (int) $post->ID );
			if ( is_wp_error( $snap ) ) {
				continue;
			}
			$pages[] = $snap;
		}

		return array(
			'snapshotVersion' => '1.0.0',
			'websiteId'       => $website_id,
			'exportedAt'      => gmdate( 'c' ),
			'pageCount'       => count( $pages ),
			'pages'           => $pages,
			'siteIdentity'    => Site_Identity::get(),
		);
	}
}
