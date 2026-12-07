<?php
/**
 * Production Elementor adapter.
 *
 * Preserves PoC Free mappings (container, heading, text, image, button) from
 * aiwp-elementor-bridge Elementor_Adapter_V3 and extends with composites.
 * NEVER wraps the whole site in an HTML widget. NEVER evals AI PHP.
 *
 * @package AIWP_WP_Integration
 */

declare(strict_types=1);

namespace AIWP\WPIntegration\Adapters;

use AIWP\WPIntegration\Component_Registry;
use WP_Error;

final class Elementor_Adapter_Production implements Elementor_Adapter_Interface {
	public const META_DATA          = '_elementor_data';
	public const META_EDIT_MODE     = '_elementor_edit_mode';
	public const META_VERSION       = '_elementor_version';
	public const META_PLATFORM_IDS  = '_aiwp_platform_component_ids';
	public const META_PLATFORM_HASH = '_aiwp_content_hash';
	public const META_WEBSITE_ID    = '_aiwp_website_id';
	public const META_PROJECT_ID    = '_aiwp_project_id';
	public const META_CLIENT_ID     = '_aiwp_client_id';

	public function get_name(): string {
		return 'elementor-production-v1';
	}

	public function supports_environment(): bool {
		if ( ! class_exists( '\Elementor\Plugin' ) ) {
			return false;
		}
		if ( ! defined( 'ELEMENTOR_VERSION' ) ) {
			return true;
		}
		return version_compare( (string) ELEMENTOR_VERSION, '3.0.0', '>=' );
	}

	public function convert_page( array $page_tree, array $assets ): array {
		$warnings = array();
		$id_map   = array();

		// PoC shape: { root: component }
		if ( isset( $page_tree['root'] ) && is_array( $page_tree['root'] ) ) {
			$element = $this->map_component( $page_tree['root'], $assets, $warnings, $id_map );
			return array(
				'elements' => array( $element ),
				'warnings' => $warnings,
				'id_map'   => $id_map,
			);
		}

		// Production 1.0.0 shape: page + sections + components lists resolved by caller into tree.
		$children = array();
		foreach ( ( $page_tree['elements'] ?? array() ) as $node ) {
			if ( is_array( $node ) ) {
				$children[] = $this->map_component( $node, $assets, $warnings, $id_map );
			}
		}

		$root = array(
			'id'       => $this->elementor_id_from_platform( (string) ( $page_tree['id'] ?? 'page_root' ) ),
			'elType'   => 'container',
			'isInner'  => false,
			'settings' => array(
				'flex_direction'   => 'column',
				'aiwp_platform_id' => (string) ( $page_tree['id'] ?? 'page_root' ),
			),
			'elements' => $children,
		);

		return array(
			'elements' => array( $root ),
			'warnings' => $warnings,
			'id_map'   => $id_map,
		);
	}

	public function apply_to_post( int $post_id, array $elements ) {
		if ( $post_id <= 0 ) {
			return new WP_Error( 'aiwp_wp_invalid_post', 'Invalid post ID.', array( 'status' => 400 ) );
		}

		// Prevent Elementor after_save webhook feedback loops for platform applies.
		$suppress = isset( $GLOBALS['aiwp_wp_suppress_token'] )
			? (string) $GLOBALS['aiwp_wp_suppress_token']
			: 'platform-apply';
		\AIWP\WPIntegration\Change_Capture::arm_suppress( $post_id, $suppress, 180 );

		$json = wp_json_encode( $elements );
		if ( false === $json ) {
			return new WP_Error( 'aiwp_wp_encode_failed', 'Failed to encode Elementor data.', array( 'status' => 500 ) );
		}

		update_post_meta( $post_id, self::META_DATA, wp_slash( $json ) );
		update_post_meta( $post_id, self::META_EDIT_MODE, 'builder' );
		update_post_meta( $post_id, '_elementor_template_type', 'wp-page' );
		update_post_meta( $post_id, '_elementor_page_settings', array() );

		if ( defined( 'ELEMENTOR_VERSION' ) ) {
			update_post_meta( $post_id, self::META_VERSION, ELEMENTOR_VERSION );
		}

		if ( class_exists( '\Elementor\Plugin' ) ) {
			$documents = \Elementor\Plugin::$instance->documents ?? null;
			if ( $documents && method_exists( $documents, 'get' ) ) {
				$document = $documents->get( $post_id );
				if ( $document && method_exists( $document, 'save' ) ) {
					$document->save( array( 'elements' => $elements ) );
				}
			}
		}

		return true;
	}

	public function export_snapshot( int $post_id ) {
		$raw = get_post_meta( $post_id, self::META_DATA, true );
		if ( ! is_string( $raw ) || '' === $raw ) {
			return new WP_Error( 'aiwp_wp_no_elementor_data', 'No Elementor data on post.', array( 'status' => 404 ) );
		}
		$decoded = json_decode( $raw, true );
		if ( ! is_array( $decoded ) ) {
			return new WP_Error( 'aiwp_wp_corrupt_elementor_data', 'Elementor data is not valid JSON.', array( 'status' => 500 ) );
		}
		$id_map = get_post_meta( $post_id, self::META_PLATFORM_IDS, true );
		if ( ! is_array( $id_map ) ) {
			$id_map = array();
		}
		$hash = hash( 'sha256', $this->canonical_json( $decoded ) );

		return array(
			'snapshotVersion'  => '1.0.0',
			'adapter'          => $this->get_name(),
			'sourcePostId'     => $post_id,
			'exportedAt'       => gmdate( 'c' ),
			'elementorVersion' => defined( 'ELEMENTOR_VERSION' ) ? ELEMENTOR_VERSION : null,
			'contentHash'      => $hash,
			'platformIdMap'    => $id_map,
			'elementorData'    => $decoded,
			'clientId'         => get_post_meta( $post_id, self::META_CLIENT_ID, true ),
			'projectId'        => get_post_meta( $post_id, self::META_PROJECT_ID, true ),
			'websiteId'        => get_post_meta( $post_id, self::META_WEBSITE_ID, true ),
		);
	}

	public function restore_snapshot( int $post_id, array $snapshot ) {
		$elements = $snapshot['elementorData'] ?? null;
		if ( ! is_array( $elements ) ) {
			return new WP_Error( 'aiwp_wp_invalid_snapshot', 'Snapshot missing elementorData.', array( 'status' => 400 ) );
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
	 * @param array<string,mixed>               $component Component.
	 * @param array<string,array<string,mixed>> $assets    Assets.
	 * @param array<int,string>                 $warnings  Warnings.
	 * @param array<string,string>              $id_map    Id map.
	 * @return array<string,mixed>
	 */
	private function map_component( array $component, array $assets, array &$warnings, array &$id_map ): array {
		$platform_id = (string) ( $component['id'] ?? uniqid( 'cmp_', false ) );
		$el_id       = $this->elementor_id_from_platform( $platform_id );
		$id_map[ $platform_id ] = $el_id;
		$type  = (string) ( $component['type'] ?? '' );
		$props = is_array( $component['props'] ?? null ) ? $component['props'] : array();

		$dep = Component_Registry::validate_dependencies( $type );
		foreach ( $dep['warnings'] as $w ) {
			$warnings[] = $w;
		}
		if ( ! $dep['ok'] && empty( $dep['use_fallback'] ) ) {
			$warnings[] = sprintf( 'Skipped component "%s" type "%s".', $platform_id, $type );
			return $this->empty_container( $el_id, $platform_id );
		}
		if ( ! empty( $dep['use_fallback'] ) && 'contact_form_placeholder' === $dep['use_fallback'] ) {
			$type = 'cta';
			$props = array_merge(
				array(
					'heading' => (string) ( $props['heading'] ?? 'Contact us' ),
					'label'   => (string) ( $props['label'] ?? 'Get in touch' ),
					'url'     => (string) ( $props['url'] ?? '/contact' ),
				),
				$props
			);
		}

		switch ( $type ) {
			case 'container':
			case 'header':
			case 'footer':
				return $this->map_container( $el_id, $platform_id, $component, $assets, $warnings, $id_map, $props );

			case 'heading':
				return $this->map_heading( $el_id, $platform_id, $props );

			case 'text':
				return $this->map_text( $el_id, $platform_id, $props );

			case 'image':
				return $this->map_image( $el_id, $platform_id, $props, $assets, $warnings );

			case 'button':
				return $this->map_button( $el_id, $platform_id, $props );

			case 'hero':
				return $this->map_hero( $el_id, $platform_id, $props, $assets, $warnings, $id_map );

			case 'services':
				return $this->map_services( $el_id, $platform_id, $props, $warnings, $id_map );

			case 'testimonials':
				return $this->map_testimonials( $el_id, $platform_id, $props, $warnings, $id_map );

			case 'cta':
				return $this->map_cta( $el_id, $platform_id, $props, $warnings, $id_map );

			case 'navigation':
				return $this->map_navigation( $el_id, $platform_id, $props, $warnings, $id_map );

			case 'contact_form':
				// Only reached when Pro is active (otherwise fallback above).
				return array(
					'id'         => $el_id,
					'elType'     => 'widget',
					'widgetType' => 'form',
					'settings'   => array(
						'form_name'        => (string) ( $props['name'] ?? 'Contact' ),
						'aiwp_platform_id' => $platform_id,
					),
					'elements'   => array(),
				);

			default:
				$warnings[] = sprintf( 'Skipped unsupported type "%s" (%s).', $type, $platform_id );
				return $this->empty_container( $el_id, $platform_id );
		}
	}

	/** PoC-preserved container mapping. */
	private function map_container( string $el_id, string $platform_id, array $component, array $assets, array &$warnings, array &$id_map, array $props ): array {
		$children = array();
		foreach ( ( $component['children'] ?? array() ) as $child ) {
			if ( is_array( $child ) ) {
				$children[] = $this->map_component( $child, $assets, $warnings, $id_map );
			}
		}
		foreach ( ( $component['childComponents'] ?? array() ) as $child ) {
			if ( is_array( $child ) ) {
				$children[] = $this->map_component( $child, $assets, $warnings, $id_map );
			}
		}
		return array(
			'id'       => $el_id,
			'elType'   => 'container',
			'isInner'  => false,
			'settings' => array(
				'flex_direction'   => (string) ( $props['flexDirection'] ?? 'column' ),
				'aiwp_platform_id' => $platform_id,
			),
			'elements' => $children,
		);
	}

	/** PoC-preserved heading mapping. */
	private function map_heading( string $el_id, string $platform_id, array $props ): array {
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
	}

	/** PoC-preserved text mapping. */
	private function map_text( string $el_id, string $platform_id, array $props ): array {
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
	}

	/** PoC-preserved image mapping. */
	private function map_image( string $el_id, string $platform_id, array $props, array $assets, array &$warnings ): array {
		$asset_id = (string) ( $props['assetId'] ?? '' );
		$asset    = $assets[ $asset_id ] ?? null;
		$url      = is_array( $asset ) ? (string) ( $asset['url'] ?? '' ) : (string) ( $props['url'] ?? '' );
		$alt      = is_array( $asset ) ? (string) ( $asset['alt'] ?? ( $props['alt'] ?? '' ) ) : (string) ( $props['alt'] ?? '' );
		$media_id = is_array( $asset ) ? (string) ( $asset['wpAttachmentId'] ?? '' ) : '';
		if ( '' === $url && '' === $media_id ) {
			$warnings[] = sprintf( 'Image component "%s" missing resolvable asset.', $platform_id );
		}
		return array(
			'id'         => $el_id,
			'elType'     => 'widget',
			'widgetType' => 'image',
			'settings'   => array(
				'image'            => array(
					'url' => esc_url_raw( $url ),
					'id'  => $media_id,
					'alt' => $alt,
				),
				'aiwp_platform_id' => $platform_id,
			),
			'elements'   => array(),
		);
	}

	/** PoC-preserved button mapping. */
	private function map_button( string $el_id, string $platform_id, array $props ): array {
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
	}

	private function map_hero( string $el_id, string $platform_id, array $props, array $assets, array &$warnings, array &$id_map ): array {
		$children = array(
			$this->map_heading( $this->elementor_id_from_platform( $platform_id . '_h' ), $platform_id . '_h', array(
				'text'  => (string) ( $props['heading'] ?? $props['text'] ?? 'Welcome' ),
				'level' => 1,
			) ),
			$this->map_text( $this->elementor_id_from_platform( $platform_id . '_t' ), $platform_id . '_t', array(
				'text' => (string) ( $props['subheading'] ?? $props['body'] ?? '' ),
			) ),
		);
		if ( ! empty( $props['assetId'] ) || ! empty( $props['url'] ) ) {
			$children[] = $this->map_image(
				$this->elementor_id_from_platform( $platform_id . '_img' ),
				$platform_id . '_img',
				$props,
				$assets,
				$warnings
			);
		}
		if ( ! empty( $props['label'] ) || ! empty( $props['ctaLabel'] ) ) {
			$children[] = $this->map_button(
				$this->elementor_id_from_platform( $platform_id . '_btn' ),
				$platform_id . '_btn',
				array(
					'label' => (string) ( $props['ctaLabel'] ?? $props['label'] ?? 'Learn more' ),
					'url'   => (string) ( $props['url'] ?? '#' ),
				)
			);
		}
		return array(
			'id'       => $el_id,
			'elType'   => 'container',
			'settings' => array(
				'flex_direction'   => 'column',
				'aiwp_platform_id' => $platform_id,
				'aiwp_composite'   => 'hero',
			),
			'elements' => $children,
		);
	}

	private function map_services( string $el_id, string $platform_id, array $props, array &$warnings, array &$id_map ): array {
		$items = is_array( $props['items'] ?? null ) ? $props['items'] : array();
		$children = array(
			$this->map_heading( $this->elementor_id_from_platform( $platform_id . '_h' ), $platform_id . '_h', array(
				'text'  => (string) ( $props['heading'] ?? 'Services' ),
				'level' => 2,
			) ),
		);
		foreach ( $items as $i => $item ) {
			if ( ! is_array( $item ) ) {
				continue;
			}
			$children[] = $this->map_heading( $this->elementor_id_from_platform( $platform_id . '_i' . $i ), $platform_id . '_i' . $i, array(
				'text'  => (string) ( $item['title'] ?? 'Service' ),
				'level' => 3,
			) );
			$children[] = $this->map_text( $this->elementor_id_from_platform( $platform_id . '_d' . $i ), $platform_id . '_d' . $i, array(
				'text' => (string) ( $item['description'] ?? '' ),
			) );
		}
		return array(
			'id'       => $el_id,
			'elType'   => 'container',
			'settings' => array( 'aiwp_platform_id' => $platform_id, 'aiwp_composite' => 'services' ),
			'elements' => $children,
		);
	}

	private function map_testimonials( string $el_id, string $platform_id, array $props, array &$warnings, array &$id_map ): array {
		$items = is_array( $props['items'] ?? null ) ? $props['items'] : array();
		$children = array(
			$this->map_heading( $this->elementor_id_from_platform( $platform_id . '_h' ), $platform_id . '_h', array(
				'text'  => (string) ( $props['heading'] ?? 'Testimonials' ),
				'level' => 2,
			) ),
		);
		foreach ( $items as $i => $item ) {
			if ( ! is_array( $item ) ) {
				continue;
			}
			$children[] = $this->map_text( $this->elementor_id_from_platform( $platform_id . '_q' . $i ), $platform_id . '_q' . $i, array(
				'text' => (string) ( $item['quote'] ?? '' ),
			) );
			$children[] = $this->map_heading( $this->elementor_id_from_platform( $platform_id . '_a' . $i ), $platform_id . '_a' . $i, array(
				'text'  => (string) ( $item['author'] ?? '' ),
				'level' => 4,
			) );
		}
		return array(
			'id'       => $el_id,
			'elType'   => 'container',
			'settings' => array( 'aiwp_platform_id' => $platform_id, 'aiwp_composite' => 'testimonials' ),
			'elements' => $children,
		);
	}

	private function map_cta( string $el_id, string $platform_id, array $props, array &$warnings, array &$id_map ): array {
		return array(
			'id'       => $el_id,
			'elType'   => 'container',
			'settings' => array( 'aiwp_platform_id' => $platform_id, 'aiwp_composite' => 'cta' ),
			'elements' => array(
				$this->map_heading( $this->elementor_id_from_platform( $platform_id . '_h' ), $platform_id . '_h', array(
					'text'  => (string) ( $props['heading'] ?? 'Get started' ),
					'level' => 2,
				) ),
				$this->map_button( $this->elementor_id_from_platform( $platform_id . '_b' ), $platform_id . '_b', array(
					'label' => (string) ( $props['label'] ?? 'Contact' ),
					'url'   => (string) ( $props['url'] ?? '#' ),
				) ),
			),
		);
	}

	private function map_navigation( string $el_id, string $platform_id, array $props, array &$warnings, array &$id_map ): array {
		$items = is_array( $props['items'] ?? null ) ? $props['items'] : array();
		$children = array();
		foreach ( $items as $i => $item ) {
			if ( ! is_array( $item ) ) {
				continue;
			}
			$children[] = $this->map_button(
				$this->elementor_id_from_platform( $platform_id . '_n' . $i ),
				$platform_id . '_n' . $i,
				array(
					'label' => (string) ( $item['label'] ?? 'Link' ),
					'url'   => (string) ( $item['href'] ?? $item['url'] ?? '#' ),
				)
			);
		}
		$warnings[] = 'Navigation mapped as Free-safe button row (nav-menu / Theme Builder not assumed).';
		return array(
			'id'       => $el_id,
			'elType'   => 'container',
			'settings' => array(
				'flex_direction'   => 'row',
				'aiwp_platform_id' => $platform_id,
				'aiwp_composite'   => 'navigation',
			),
			'elements' => $children,
		);
	}

	private function empty_container( string $el_id, string $platform_id ): array {
		return array(
			'id'       => $el_id,
			'elType'   => 'container',
			'settings' => array( 'aiwp_platform_id' => $platform_id ),
			'elements' => array(),
		);
	}

	private function elementor_id_from_platform( string $platform_id ): string {
		return substr( md5( 'aiwp:' . $platform_id ), 0, 7 );
	}

	/**
	 * @param mixed $value Value.
	 */
	private function canonical_json( $value ): string {
		return wp_json_encode( $value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ) ?: '';
	}
}
