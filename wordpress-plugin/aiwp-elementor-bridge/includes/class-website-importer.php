<?php
/**
 * Creates draft pages from platform website JSON via the Elementor adapter.
 *
 * @package AIWP_Elementor_Bridge
 */

declare(strict_types=1);

namespace AIWP\ElementorBridge;

use AIWP\ElementorBridge\Adapters\Elementor_Adapter_Interface;
use AIWP\ElementorBridge\Adapters\Elementor_Adapter_V3;
use WP_Error;

final class Website_Importer {
	private Schema_Validator $validator;

	public function __construct( ?Schema_Validator $validator = null ) {
		$this->validator = $validator ?? new Schema_Validator();
	}

	public function resolve_adapter(): Elementor_Adapter_Interface|WP_Error {
		$adapter = new Elementor_Adapter_V3();
		if ( ! $adapter->supports_environment() ) {
			return new WP_Error(
				'aiwp_eb_adapter_unsupported',
				'Elementor v3 Free adapter environment not available.',
				array( 'status' => 503 )
			);
		}
		return $adapter;
	}

	/**
	 * @param array<string,mixed> $document Validated website JSON.
	 * @param int                 $page_index Page index in site.pages.
	 * @return array<string,mixed>|WP_Error
	 */
	public function import_page_as_draft( array $document, int $page_index = 0 ) {
		$validation = $this->validator->validate( $document );
		if ( is_wp_error( $validation ) ) {
			return $validation;
		}

		$adapter = $this->resolve_adapter();
		if ( is_wp_error( $adapter ) ) {
			return $adapter;
		}

		$page = $document['site']['pages'][ $page_index ] ?? null;
		if ( ! is_array( $page ) ) {
			return new WP_Error( 'aiwp_eb_page_missing', 'Requested page index not found.', array( 'status' => 400 ) );
		}

		$assets = array();
		foreach ( ( $document['assets'] ?? array() ) as $asset ) {
			if ( is_array( $asset ) && ! empty( $asset['id'] ) ) {
				$assets[ (string) $asset['id'] ] = $asset;
			}
		}

		$converted = $adapter->convert_page_root( $page['root'], $assets );

		$post_id = wp_insert_post(
			array(
				'post_type'    => 'page',
				'post_status'  => 'draft',
				'post_title'   => sanitize_text_field( (string) ( $page['title'] ?? 'AIWP PoC Page' ) ),
				'post_name'    => sanitize_title( (string) ( $page['slug'] ?? 'aiwp-elementor-poc' ) ),
				'post_content' => '', // Content lives in Elementor data, not HTML dump.
			),
			true
		);

		if ( is_wp_error( $post_id ) ) {
			return $post_id;
		}

		$apply = $adapter->apply_to_post( (int) $post_id, $converted['elements'] );
		if ( is_wp_error( $apply ) ) {
			return $apply;
		}

		update_post_meta( (int) $post_id, Elementor_Adapter_V3::META_PLATFORM_IDS, $converted['id_map'] );
		$hash = hash( 'sha256', wp_json_encode( $converted['elements'] ) ?: '' );
		update_post_meta( (int) $post_id, Elementor_Adapter_V3::META_PLATFORM_HASH, $hash );

		return array(
			'postId'     => (int) $post_id,
			'editUrl'    => get_edit_post_link( (int) $post_id, 'raw' ),
			'elementorUrl' => $this->elementor_edit_url( (int) $post_id ),
			'adapter'    => $adapter->get_name(),
			'warnings'   => $converted['warnings'],
			'idMap'      => $converted['id_map'],
			'contentHash'=> $hash,
			'liveValidation' => 'pending_manual',
		);
	}

	private function elementor_edit_url( int $post_id ): string {
		return admin_url( 'post.php?post=' . $post_id . '&action=elementor' );
	}
}
