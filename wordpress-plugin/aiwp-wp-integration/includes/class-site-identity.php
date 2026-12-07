<?php
/**
 * Explicit WordPress site ↔ client/project association.
 *
 * @package AIWP_WP_Integration
 */

declare(strict_types=1);

namespace AIWP\WPIntegration;

use WP_Error;

final class Site_Identity {
	public const OPTION_KEY = 'aiwp_wp_site_identity';

	/**
	 * @return array{site_key:string,client_id:string,project_id:string,website_id:string,environment:string}
	 */
	public static function get(): array {
		$raw = get_option( self::OPTION_KEY, array() );
		if ( ! is_array( $raw ) ) {
			$raw = array();
		}
		return array(
			'site_key'    => (string) ( $raw['site_key'] ?? '' ),
			'client_id'   => (string) ( $raw['client_id'] ?? '' ),
			'project_id'  => (string) ( $raw['project_id'] ?? '' ),
			'website_id'  => (string) ( $raw['website_id'] ?? '' ),
			'environment' => (string) ( $raw['environment'] ?? 'staging' ),
		);
	}

	/**
	 * @param array<string,string> $identity Identity payload.
	 * @return true|WP_Error
	 */
	public static function set( array $identity ) {
		$site_key   = sanitize_text_field( (string) ( $identity['site_key'] ?? '' ) );
		$client_id  = sanitize_text_field( (string) ( $identity['client_id'] ?? '' ) );
		$project_id = sanitize_text_field( (string) ( $identity['project_id'] ?? '' ) );
		$website_id = sanitize_text_field( (string) ( $identity['website_id'] ?? '' ) );
		$environment = sanitize_text_field( (string) ( $identity['environment'] ?? 'staging' ) );

		if ( '' === $site_key || '' === $client_id || '' === $project_id ) {
			return new WP_Error(
				'aiwp_wp_identity_incomplete',
				'site_key, client_id, and project_id are required.',
				array( 'status' => 400 )
			);
		}

		if ( ! in_array( $environment, array( 'staging', 'draft', 'production' ), true ) ) {
			$environment = 'staging';
		}

		// Production publish is out of scope for generation — force non-production apply target.
		if ( 'production' === $environment ) {
			return new WP_Error(
				'aiwp_wp_production_forbidden',
				'Plugin apply targets staging/draft only. Production association must not receive generation writes.',
				array( 'status' => 403 )
			);
		}

		update_option(
			self::OPTION_KEY,
			array(
				'site_key'    => $site_key,
				'client_id'   => $client_id,
				'project_id'  => $project_id,
				'website_id'  => $website_id,
				'environment' => $environment,
			),
			false
		);

		return true;
	}

	/**
	 * Prevent cross-client website updates.
	 *
	 * @return true|WP_Error
	 */
	public static function assert_matches( string $client_id, string $project_id, ?string $website_id = null ) {
		$identity = self::get();
		if ( '' === $identity['site_key'] ) {
			return new WP_Error(
				'aiwp_wp_identity_missing',
				'WordPress site identity is not configured. Associate client/project before applying.',
				array( 'status' => 409 )
			);
		}
		if ( ! hash_equals( $identity['client_id'], $client_id ) ) {
			return new WP_Error(
				'aiwp_wp_client_mismatch',
				'Request client_id does not match this WordPress site association.',
				array( 'status' => 403 )
			);
		}
		if ( ! hash_equals( $identity['project_id'], $project_id ) ) {
			return new WP_Error(
				'aiwp_wp_project_mismatch',
				'Request project_id does not match this WordPress site association.',
				array( 'status' => 403 )
			);
		}
		if ( null !== $website_id && '' !== $identity['website_id'] && ! hash_equals( $identity['website_id'], $website_id ) ) {
			return new WP_Error(
				'aiwp_wp_website_mismatch',
				'Request website_id does not match this WordPress site association.',
				array( 'status' => 403 )
			);
		}
		return true;
	}
}
