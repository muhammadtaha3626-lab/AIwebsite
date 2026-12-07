<?php
/**
 * Draft page creation from validated website JSON.
 *
 * @package AIWP_WP_Integration
 */

declare(strict_types=1);

namespace AIWP\WPIntegration;

use AIWP\WPIntegration\Adapters\Elementor_Adapter_Production;
use WP_Error;

final class Website_Importer {
	private Schema_Validator $validator;

	public function __construct( ?Schema_Validator $validator = null ) {
		$this->validator = $validator ?? new Schema_Validator();
	}

	/**
	 * @param array<string,mixed> $document Website JSON.
	 * @param array<string,mixed> $context  client_id, project_id, website_id.
	 * @return array<string,mixed>|WP_Error
	 */
	public function import_as_drafts( array $document, array $context ) {
		$validation = $this->validator->validate( $document );
		if ( is_wp_error( $validation ) ) {
			return $validation;
		}

		$client_id  = (string) ( $context['client_id'] ?? '' );
		$project_id = (string) ( $context['project_id'] ?? '' );
		$website_id = (string) ( $context['website_id'] ?? ( $document['websiteId'] ?? '' ) );

		$match = Site_Identity::assert_matches( $client_id, $project_id, $website_id !== '' ? $website_id : null );
		if ( is_wp_error( $match ) ) {
			return $match;
		}

		$adapter = new Elementor_Adapter_Production();
		if ( ! $adapter->supports_environment() ) {
			return new WP_Error(
				'aiwp_wp_adapter_unsupported',
				'Elementor production adapter environment not available.',
				array( 'status' => 503 )
			);
		}

		$asset_map = array();
		$warnings  = array();
		$refs      = is_array( $document['assetReferences'] ?? null )
			? $document['assetReferences']
			: ( is_array( $document['assets'] ?? null ) ? $document['assets'] : array() );
		if ( $refs ) {
			$mapped = ( new Asset_Mapper() )->map_assets( $refs );
			if ( is_wp_error( $mapped ) ) {
				return $mapped;
			}
			$asset_map = $mapped['assets'];
			$warnings  = array_merge( $warnings, $mapped['warnings'] );
		}

		$pages_out = array();
		$version   = (string) ( $document['schemaVersion'] ?? '' );

		if ( '0.1.0-poc' === $version ) {
			$page = $document['site']['pages'][0] ?? null;
			if ( ! is_array( $page ) ) {
				return new WP_Error( 'aiwp_wp_page_missing', 'PoC page missing.', array( 'status' => 400 ) );
			}
			$result = $this->create_draft_page( $adapter, $page, $page, $asset_map, $client_id, $project_id, $website_id, $document );
			if ( is_wp_error( $result ) ) {
				return $result;
			}
			$pages_out[] = $result;
			$warnings    = array_merge( $warnings, $result['warnings'] );
		} else {
			$components_by_id = array();
			foreach ( ( $document['components'] ?? array() ) as $comp ) {
				if ( is_array( $comp ) && ! empty( $comp['id'] ) ) {
					$components_by_id[ (string) $comp['id'] ] = $comp;
				}
			}
			$sections_by_id = array();
			foreach ( ( $document['sections'] ?? array() ) as $sec ) {
				if ( is_array( $sec ) && ! empty( $sec['id'] ) ) {
					$sections_by_id[ (string) $sec['id'] ] = $sec;
				}
			}

			foreach ( ( $document['pages'] ?? array() ) as $page ) {
				if ( ! is_array( $page ) ) {
					continue;
				}
				$tree_elements = array();
				foreach ( ( $page['sectionIds'] ?? array() ) as $sid ) {
					$section = $sections_by_id[ (string) $sid ] ?? null;
					if ( ! is_array( $section ) ) {
						$warnings[] = sprintf( 'Missing section %s', $sid );
						continue;
					}
					$child_comps = array();
					foreach ( ( $section['componentIds'] ?? array() ) as $cid ) {
						$comp = $components_by_id[ (string) $cid ] ?? null;
						if ( is_array( $comp ) ) {
							$child_comps[] = $this->hydrate_children( $comp, $components_by_id );
						}
					}
					$tree_elements[] = array(
						'id'              => (string) $section['id'],
						'type'            => 'container',
						'props'           => is_array( $section['props'] ?? null ) ? $section['props'] : array(),
						'childComponents' => $child_comps,
					);
				}
				$page_tree = array(
					'id'       => (string) ( $page['id'] ?? 'page' ),
					'elements' => $tree_elements,
				);
				$result = $this->create_draft_page( $adapter, $page, $page_tree, $asset_map, $client_id, $project_id, $website_id, $document );
				if ( is_wp_error( $result ) ) {
					return $result;
				}
				$pages_out[] = $result;
				$warnings    = array_merge( $warnings, $result['warnings'] );
			}
		}

		return array(
			'pages'              => $pages_out,
			'warnings'           => array_values( array_unique( $warnings ) ),
			'compatibility'      => Compatibility::probe(),
			'liveNativeEditTest' => 'pending_manual',
			'note'               => 'Draft pages only. Complete native Elementor edit checklist on disposable staging.',
		);
	}

	/**
	 * @param array<string,mixed> $comp Component.
	 * @param array<string,array<string,mixed>> $by_id Components.
	 * @return array<string,mixed>
	 */
	private function hydrate_children( array $comp, array $by_id ): array {
		$children = array();
		foreach ( ( $comp['childrenIds'] ?? array() ) as $cid ) {
			$child = $by_id[ (string) $cid ] ?? null;
			if ( is_array( $child ) ) {
				$children[] = $this->hydrate_children( $child, $by_id );
			}
		}
		$comp['children'] = $children;
		return $comp;
	}

	/**
	 * @param array<string,mixed> $page_meta Page meta (title/slug).
	 * @param array<string,mixed> $page_tree Tree for adapter.
	 * @param array<string,array<string,mixed>> $assets Assets.
	 * @param array<string,mixed> $document Full document.
	 * @return array<string,mixed>|WP_Error
	 */
	private function create_draft_page(
		Elementor_Adapter_Production $adapter,
		array $page_meta,
		array $page_tree,
		array $assets,
		string $client_id,
		string $project_id,
		string $website_id,
		array $document
	) {
		$converted = isset( $page_tree['root'] )
			? $adapter->convert_page( $page_tree, $assets )
			: $adapter->convert_page( $page_tree, $assets );

		$post_id = wp_insert_post(
			array(
				'post_type'    => 'page',
				'post_status'  => 'draft',
				'post_title'   => sanitize_text_field( (string) ( $page_meta['title'] ?? 'AIWP Page' ) ),
				'post_name'    => sanitize_title( (string) ( $page_meta['slug'] ?? 'aiwp-page' ) ),
				'post_content' => '',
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

		update_post_meta( (int) $post_id, Elementor_Adapter_Production::META_PLATFORM_IDS, $converted['id_map'] );
		$hash = hash( 'sha256', wp_json_encode( $converted['elements'] ) ?: '' );
		update_post_meta( (int) $post_id, Elementor_Adapter_Production::META_PLATFORM_HASH, $hash );
		update_post_meta( (int) $post_id, Elementor_Adapter_Production::META_CLIENT_ID, $client_id );
		update_post_meta( (int) $post_id, Elementor_Adapter_Production::META_PROJECT_ID, $project_id );
		update_post_meta( (int) $post_id, Elementor_Adapter_Production::META_WEBSITE_ID, $website_id );

		$style = Global_Styles::apply_to_post(
			(int) $post_id,
			is_array( $document['designTokens'] ?? null ) ? $document['designTokens'] : array()
		);

		return array(
			'postId'       => (int) $post_id,
			'pageId'       => (string) ( $page_meta['id'] ?? '' ),
			'title'        => (string) ( $page_meta['title'] ?? '' ),
			'editUrl'      => get_edit_post_link( (int) $post_id, 'raw' ),
			'elementorUrl' => admin_url( 'post.php?post=' . (int) $post_id . '&action=elementor' ),
			'adapter'      => $adapter->get_name(),
			'warnings'     => array_merge( $converted['warnings'], $style['warnings'] ),
			'idMap'        => $converted['id_map'],
			'contentHash'  => $hash,
		);
	}
}
