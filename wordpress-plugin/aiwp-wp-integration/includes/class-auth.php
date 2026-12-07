<?php
/**
 * Secure plugin authentication: capability OR HMAC site secret.
 *
 * @package AIWP_WP_Integration
 */

declare(strict_types=1);

namespace AIWP\WPIntegration;

use WP_Error;
use WP_REST_Request;

final class Auth {
	public const CAPABILITY = 'edit_pages';

	/**
	 * @return true|WP_Error
	 */
	public static function authorize( WP_REST_Request $request ) {
		if ( is_user_logged_in() && current_user_can( self::CAPABILITY ) ) {
			return true;
		}

		$secret = self::configured_secret();
		if ( '' === $secret ) {
			return new WP_Error(
				'aiwp_wp_unauthorized',
				'Authentication required. Use edit_pages session or configure AIWP_WP_HMAC_SECRET.',
				array( 'status' => 401 )
			);
		}

		$timestamp = (string) $request->get_header( 'x-aiwp-timestamp' );
		$signature = (string) $request->get_header( 'x-aiwp-signature' );
		$site_key  = (string) $request->get_header( 'x-aiwp-site-key' );

		if ( '' === $timestamp || '' === $signature || '' === $site_key ) {
			return new WP_Error(
				'aiwp_wp_auth_headers',
				'Missing X-AIWP-Timestamp, X-AIWP-Signature, or X-AIWP-Site-Key.',
				array( 'status' => 401 )
			);
		}

		$identity = Site_Identity::get();
		if ( '' === $identity['site_key'] || ! hash_equals( $identity['site_key'], $site_key ) ) {
			return new WP_Error(
				'aiwp_wp_site_key',
				'Site key does not match configured WordPress site identity.',
				array( 'status' => 403 )
			);
		}

		$ts = strtotime( $timestamp );
		if ( false === $ts || abs( time() - $ts ) > 300 ) {
			return new WP_Error(
				'aiwp_wp_timestamp',
				'Timestamp skew too large.',
				array( 'status' => 401 )
			);
		}

		$body = $request->get_body();
		$expected = hash_hmac( 'sha256', $timestamp . '.' . $body, $secret );
		if ( ! hash_equals( $expected, $signature ) ) {
			return new WP_Error(
				'aiwp_wp_signature',
				'Invalid HMAC signature.',
				array( 'status' => 403 )
			);
		}

		return true;
	}

	public static function configured_secret(): string {
		if ( defined( 'AIWP_WP_HMAC_SECRET' ) ) {
			return (string) AIWP_WP_HMAC_SECRET;
		}
		$env = getenv( 'AIWP_WP_HMAC_SECRET' );
		return is_string( $env ) ? $env : '';
	}

	/**
	 * Capability gate for mutating draft pages.
	 *
	 * @return true|WP_Error
	 */
	public static function assert_can_edit_pages() {
		if ( is_user_logged_in() && current_user_can( self::CAPABILITY ) ) {
			return true;
		}
		// HMAC path is treated as machine identity with edit rights for staging drafts only.
		if ( '' !== self::configured_secret() ) {
			return true;
		}
		return new WP_Error(
			'aiwp_wp_capability',
			'edit_pages capability required.',
			array( 'status' => 403 )
		);
	}
}
