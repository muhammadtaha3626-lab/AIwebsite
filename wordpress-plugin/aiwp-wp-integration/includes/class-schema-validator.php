<?php
/**
 * Website schema validation for production JSON 1.0.0 (and PoC 0.1.0-poc passthrough notes).
 *
 * @package AIWP_WP_Integration
 */

declare(strict_types=1);

namespace AIWP\WPIntegration;

use WP_Error;

final class Schema_Validator {
	/**
	 * @param array<string,mixed> $document Document.
	 * @return true|WP_Error
	 */
	public function validate( array $document ) {
		$version = (string) ( $document['schemaVersion'] ?? '' );
		if ( '1.0.0' === $version ) {
			return $this->validate_v1( $document );
		}
		if ( '0.1.0-poc' === $version ) {
			// PoC documents remain importable via production plugin for continuity.
			return $this->validate_poc( $document );
		}
		return new WP_Error(
			'aiwp_wp_schema_version',
			'Unsupported schemaVersion. Expected 1.0.0 (or legacy 0.1.0-poc).',
			array( 'status' => 400 )
		);
	}

	/**
	 * @param array<string,mixed> $document Document.
	 * @return true|WP_Error
	 */
	private function validate_v1( array $document ) {
		foreach ( array( 'websiteId', 'projectId', 'siteSettings', 'pages' ) as $required ) {
			if ( ! isset( $document[ $required ] ) ) {
				return new WP_Error(
					'aiwp_wp_schema_missing',
					sprintf( 'Missing required field "%s".', $required ),
					array( 'status' => 400 )
				);
			}
		}
		if ( ! is_array( $document['pages'] ) || count( $document['pages'] ) < 1 ) {
			return new WP_Error( 'aiwp_wp_pages', 'pages must be a non-empty array.', array( 'status' => 400 ) );
		}

		$components = is_array( $document['components'] ?? null ) ? $document['components'] : array();
		foreach ( $components as $comp ) {
			if ( ! is_array( $comp ) ) {
				continue;
			}
			$type = (string) ( $comp['type'] ?? '' );
			if ( Component_Registry::is_forbidden( $type ) ) {
				return new WP_Error(
					'aiwp_wp_forbidden_component',
					sprintf( 'Forbidden component type "%s" — arbitrary HTML/PHP is not executed.', $type ),
					array( 'status' => 400 )
				);
			}
			if ( ! Component_Registry::is_known( $type ) ) {
				return new WP_Error(
					'aiwp_wp_unsupported_component',
					sprintf( 'Unsupported component type "%s".', $type ),
					array( 'status' => 400 )
				);
			}
			$props = is_array( $comp['props'] ?? null ) ? $comp['props'] : array();
			foreach ( array( 'script', 'code', 'javascript', 'php', 'eval' ) as $bad ) {
				if ( array_key_exists( $bad, $props ) ) {
					return new WP_Error(
						'aiwp_wp_executable_prop',
						sprintf( 'Executable prop "%s" is not allowed.', $bad ),
						array( 'status' => 400 )
					);
				}
			}
		}

		return true;
	}

	/**
	 * @param array<string,mixed> $document PoC document.
	 * @return true|WP_Error
	 */
	private function validate_poc( array $document ) {
		if ( empty( $document['site']['pages'] ) || ! is_array( $document['site']['pages'] ) ) {
			return new WP_Error( 'aiwp_wp_poc_pages', 'PoC document missing site.pages.', array( 'status' => 400 ) );
		}
		return true;
	}
}
