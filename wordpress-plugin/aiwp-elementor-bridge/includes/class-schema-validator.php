<?php
/**
 * Lightweight validator for the PoC website JSON subset.
 *
 * @package AIWP_Elementor_Bridge
 */

declare(strict_types=1);

namespace AIWP\ElementorBridge;

use WP_Error;

final class Schema_Validator {
	private const SUPPORTED = array( 'container', 'heading', 'text', 'image', 'button' );

	/**
	 * @param mixed $document Decoded JSON.
	 * @return true|WP_Error
	 */
	public function validate( $document ) {
		if ( ! is_array( $document ) ) {
			return new WP_Error( 'aiwp_eb_invalid_json', 'Document must be a JSON object.', array( 'status' => 400 ) );
		}

		if ( ( $document['schemaVersion'] ?? null ) !== '0.1.0-poc' ) {
			return new WP_Error( 'aiwp_eb_schema_version', 'schemaVersion must be 0.1.0-poc.', array( 'status' => 400 ) );
		}

		$site = $document['site'] ?? null;
		if ( ! is_array( $site ) || empty( $site['pages'] ) || ! is_array( $site['pages'] ) ) {
			return new WP_Error( 'aiwp_eb_missing_pages', 'site.pages is required.', array( 'status' => 400 ) );
		}

		foreach ( $site['pages'] as $page ) {
			if ( ! is_array( $page ) || empty( $page['root'] ) || ! is_array( $page['root'] ) ) {
				return new WP_Error( 'aiwp_eb_missing_root', 'Each page requires a root component.', array( 'status' => 400 ) );
			}
			$result = $this->validate_component( $page['root'] );
			if ( is_wp_error( $result ) ) {
				return $result;
			}
		}

		return true;
	}

	/**
	 * @param array<string,mixed> $component Component node.
	 * @return true|WP_Error
	 */
	private function validate_component( array $component ) {
		$id   = $component['id'] ?? '';
		$type = $component['type'] ?? '';

		if ( ! is_string( $id ) || '' === $id ) {
			return new WP_Error( 'aiwp_eb_missing_id', 'Every component requires a stable id.', array( 'status' => 400 ) );
		}

		if ( ! in_array( $type, self::SUPPORTED, true ) ) {
			return new WP_Error(
				'aiwp_eb_unsupported_type',
				sprintf( 'Unsupported component type "%s" on id "%s". PoC supports: %s', (string) $type, $id, implode( ', ', self::SUPPORTED ) ),
				array( 'status' => 400 )
			);
		}

		if ( ! empty( $component['children'] ) && is_array( $component['children'] ) ) {
			foreach ( $component['children'] as $child ) {
				if ( ! is_array( $child ) ) {
					return new WP_Error( 'aiwp_eb_invalid_child', 'Component children must be objects.', array( 'status' => 400 ) );
				}
				$result = $this->validate_component( $child );
				if ( is_wp_error( $result ) ) {
					return $result;
				}
			}
		}

		return true;
	}
}
