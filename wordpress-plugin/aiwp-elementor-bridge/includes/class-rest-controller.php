<?php
/**
 * Authenticated REST endpoints for the Elementor PoC harness.
 *
 * @package AIWP_Elementor_Bridge
 */

declare(strict_types=1);

namespace AIWP\ElementorBridge;

use WP_REST_Request;
use WP_REST_Response;

final class Rest_Controller {
	public const NAMESPACE = 'aiwp-eb/v1';

	public function register_routes(): void {
		register_rest_route(
			self::NAMESPACE,
			'/health',
			array(
				'methods'             => 'GET',
				'callback'            => array( $this, 'health' ),
				'permission_callback' => array( Auth::class, 'authorize' ),
			)
		);

		register_rest_route(
			self::NAMESPACE,
			'/import-fixture',
			array(
				'methods'             => 'POST',
				'callback'            => array( $this, 'import_fixture' ),
				'permission_callback' => array( Auth::class, 'authorize' ),
			)
		);

		register_rest_route(
			self::NAMESPACE,
			'/import',
			array(
				'methods'             => 'POST',
				'callback'            => array( $this, 'import_document' ),
				'permission_callback' => array( Auth::class, 'authorize' ),
			)
		);

		register_rest_route(
			self::NAMESPACE,
			'/snapshots/(?P<post_id>\d+)',
			array(
				'methods'             => 'GET',
				'callback'            => array( $this, 'export_snapshot' ),
				'permission_callback' => array( Auth::class, 'authorize' ),
			)
		);

		register_rest_route(
			self::NAMESPACE,
			'/snapshots/restore',
			array(
				'methods'             => 'POST',
				'callback'            => array( $this, 'restore_snapshot' ),
				'permission_callback' => array( Auth::class, 'authorize' ),
			)
		);
	}

	public function health(): WP_REST_Response {
		$compat = Compatibility::probe();
		return new WP_REST_Response(
			array(
				'plugin'         => 'aiwp-elementor-bridge',
				'version'        => AIWP_EB_VERSION,
				'compatibility'  => $compat,
				'liveValidation' => $compat['ready'] ? 'ready_for_manual_tests' : 'blocked',
			),
			$compat['ready'] ? 200 : 503
		);
	}

	public function import_fixture(): WP_REST_Response {
		$path = AIWP_EB_PLUGIN_DIR . 'fixtures/poc-minimal.json';
		if ( ! is_readable( $path ) ) {
			// Fall back to monorepo fixture path when plugin is symlinked from repo.
			$alt = dirname( AIWP_EB_PLUGIN_DIR, 3 ) . '/packages/website-schema/fixtures/poc-minimal.json';
			$path = is_readable( $alt ) ? $alt : $path;
		}

		$raw = file_get_contents( $path );
		if ( false === $raw ) {
			return new WP_REST_Response( array( 'error' => 'Fixture unreadable.' ), 500 );
		}

		$document = json_decode( $raw, true );
		if ( ! is_array( $document ) ) {
			return new WP_REST_Response( array( 'error' => 'Fixture JSON invalid.' ), 500 );
		}

		$result = ( new Website_Importer() )->import_page_as_draft( $document, 0 );
		if ( is_wp_error( $result ) ) {
			return new WP_REST_Response(
				array(
					'error' => array(
						'code'    => $result->get_error_code(),
						'message' => $result->get_error_message(),
					),
				),
				(int) ( $result->get_error_data()['status'] ?? 500 )
			);
		}

		return new WP_REST_Response( $result, 201 );
	}

	public function import_document( WP_REST_Request $request ): WP_REST_Response {
		$document = $request->get_json_params();
		if ( ! is_array( $document ) ) {
			return new WP_REST_Response( array( 'error' => 'JSON body required.' ), 400 );
		}

		$result = ( new Website_Importer() )->import_page_as_draft( $document, 0 );
		if ( is_wp_error( $result ) ) {
			return new WP_REST_Response(
				array(
					'error' => array(
						'code'    => $result->get_error_code(),
						'message' => $result->get_error_message(),
					),
				),
				(int) ( $result->get_error_data()['status'] ?? 500 )
			);
		}

		return new WP_REST_Response( $result, 201 );
	}

	public function export_snapshot( WP_REST_Request $request ): WP_REST_Response {
		$post_id = (int) $request['post_id'];
		$result  = ( new Snapshot_Service() )->export( $post_id );
		if ( is_wp_error( $result ) ) {
			return new WP_REST_Response(
				array(
					'error' => array(
						'code'    => $result->get_error_code(),
						'message' => $result->get_error_message(),
					),
				),
				(int) ( $result->get_error_data()['status'] ?? 500 )
			);
		}
		return new WP_REST_Response( $result, 200 );
	}

	public function restore_snapshot( WP_REST_Request $request ): WP_REST_Response {
		$body = $request->get_json_params();
		if ( ! is_array( $body ) || empty( $body['snapshot'] ) || ! is_array( $body['snapshot'] ) ) {
			return new WP_REST_Response( array( 'error' => 'Body must include snapshot object.' ), 400 );
		}

		$title  = isset( $body['title'] ) ? (string) $body['title'] : 'AIWP PoC Restored';
		$result = ( new Snapshot_Service() )->restore_to_new_draft( $body['snapshot'], $title );
		if ( is_wp_error( $result ) ) {
			return new WP_REST_Response(
				array(
					'error' => array(
						'code'    => $result->get_error_code(),
						'message' => $result->get_error_message(),
					),
				),
				(int) ( $result->get_error_data()['status'] ?? 500 )
			);
		}

		return new WP_REST_Response( $result, 201 );
	}
}
