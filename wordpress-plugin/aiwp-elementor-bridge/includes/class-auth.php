<?php
/**
 * Authenticated access for PoC REST endpoints.
 *
 * @package AIWP_Elementor_Bridge
 */

declare(strict_types=1);

namespace AIWP\ElementorBridge;

use WP_Error;
use WP_REST_Request;

final class Auth {
	public const CAPABILITY = 'edit_pages';

	/**
	 * Allow either a logged-in editor or a shared PoC secret header.
	 * Secret must be set via AIWP_EB_POC_SECRET (wp-config / env) on disposable staging only.
	 *
	 * @return true|WP_Error
	 */
	public static function authorize( WP_REST_Request $request ) {
		if ( is_user_logged_in() && current_user_can( self::CAPABILITY ) ) {
			return true;
		}

		$configured = self::configured_secret();
		if ( '' === $configured ) {
			return new WP_Error(
				'aiwp_eb_unauthorized',
				'Authentication required. Log in with edit_pages capability or configure AIWP_EB_POC_SECRET.',
				array( 'status' => 401 )
			);
		}

		$provided = (string) $request->get_header( 'x-aiwp-poc-secret' );
		if ( hash_equals( $configured, $provided ) ) {
			return true;
		}

		return new WP_Error(
			'aiwp_eb_forbidden',
			'Invalid PoC secret.',
			array( 'status' => 403 )
		);
	}

	public static function configured_secret(): string {
		if ( defined( 'AIWP_EB_POC_SECRET' ) ) {
			return (string) AIWP_EB_POC_SECRET;
		}
		$env = getenv( 'AIWP_EB_POC_SECRET' );
		return is_string( $env ) ? $env : '';
	}
}
