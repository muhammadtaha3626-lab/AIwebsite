<?php
/**
 * Elementor adapter contract (production).
 *
 * @package AIWP_WP_Integration
 */

declare(strict_types=1);

namespace AIWP\WPIntegration\Adapters;

use WP_Error;

interface Elementor_Adapter_Interface {
	public function get_name(): string;

	public function supports_environment(): bool;

	/**
	 * @param array<string,mixed>               $page_tree Page tree (sections/components or PoC root).
	 * @param array<string,array<string,mixed>> $assets    Assets.
	 * @return array{elements:array<int,mixed>,warnings:array<int,string>,id_map:array<string,string>}
	 */
	public function convert_page( array $page_tree, array $assets ): array;

	/**
	 * @param array<int,mixed> $elements Elements.
	 * @return true|WP_Error
	 */
	public function apply_to_post( int $post_id, array $elements );

	/**
	 * @return array<string,mixed>|WP_Error
	 */
	public function export_snapshot( int $post_id );

	/**
	 * @param array<string,mixed> $snapshot Snapshot.
	 * @return true|WP_Error
	 */
	public function restore_snapshot( int $post_id, array $snapshot );
}
