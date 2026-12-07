<?php
/**
 * Adapter contract isolating Elementor version-sensitive internals.
 *
 * @package AIWP_Elementor_Bridge
 */

declare(strict_types=1);

namespace AIWP\ElementorBridge\Adapters;

use WP_Error;

interface Elementor_Adapter_Interface {
	public function get_name(): string;

	public function supports_environment(): bool;

	/**
	 * Convert a validated PoC website page root into Elementor `_elementor_data` tree.
	 *
	 * @param array<string,mixed>               $root   Platform component tree root.
	 * @param array<string,array<string,mixed>> $assets Asset map keyed by id.
	 * @return array{elements:array<int,array<string,mixed>>,warnings:array<int,string>,id_map:array<string,string>}
	 */
	public function convert_page_root( array $root, array $assets ): array;

	/**
	 * Persist Elementor document meta on a draft page.
	 *
	 * @param int                            $post_id  WP post ID.
	 * @param array<int,array<string,mixed>> $elements Elementor elements tree.
	 * @return true|WP_Error
	 */
	public function apply_to_post( int $post_id, array $elements );

	/**
	 * Export current Elementor data + platform id map from a post.
	 *
	 * @return array<string,mixed>|WP_Error
	 */
	public function export_snapshot( int $post_id );

	/**
	 * Restore snapshot Elementor data onto a draft post.
	 *
	 * @param array<string,mixed> $snapshot Snapshot payload.
	 * @return true|WP_Error
	 */
	public function restore_snapshot( int $post_id, array $snapshot );
}
