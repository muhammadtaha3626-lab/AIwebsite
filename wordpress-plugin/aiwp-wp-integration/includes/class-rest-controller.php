<?php
/**
 * Production REST API for WordPress / Elementor integration.
 *
 * @package AIWP_WP_Integration
 */

declare(strict_types=1);

namespace AIWP\WPIntegration;

use WP_REST_Request;
use WP_REST_Response;

final class Rest_Controller {
	public const NAMESPACE = 'aiwp-wp/v1';

	public function register_routes(): void {
		$auth = array( Auth::class, 'authorize' );

		register_rest_route( self::NAMESPACE, '/health', array(
			'methods' => 'GET', 'callback' => array( $this, 'health' ), 'permission_callback' => $auth,
		) );
		register_rest_route( self::NAMESPACE, '/identity', array(
			'methods' => 'GET', 'callback' => array( $this, 'get_identity' ), 'permission_callback' => $auth,
		) );
		register_rest_route( self::NAMESPACE, '/identity', array(
			'methods' => 'POST', 'callback' => array( $this, 'set_identity' ), 'permission_callback' => $auth,
		) );
		register_rest_route( self::NAMESPACE, '/registry', array(
			'methods' => 'GET', 'callback' => array( $this, 'registry' ), 'permission_callback' => $auth,
		) );
		register_rest_route( self::NAMESPACE, '/import', array(
			'methods' => 'POST', 'callback' => array( $this, 'import_website' ), 'permission_callback' => $auth,
		) );
		register_rest_route( self::NAMESPACE, '/pages/(?P<post_id>\d+)', array(
			'methods' => 'PUT', 'callback' => array( $this, 'update_page' ), 'permission_callback' => $auth,
		) );
		register_rest_route( self::NAMESPACE, '/assets/sync', array(
			'methods' => 'POST', 'callback' => array( $this, 'sync_assets' ), 'permission_callback' => $auth,
		) );
		register_rest_route( self::NAMESPACE, '/pages/(?P<post_id>\d+)/export', array(
			'methods' => 'GET', 'callback' => array( $this, 'export_page' ), 'permission_callback' => $auth,
		) );
		register_rest_route( self::NAMESPACE, '/website/export', array(
			'methods' => 'POST', 'callback' => array( $this, 'export_website' ), 'permission_callback' => $auth,
		) );
		register_rest_route( self::NAMESPACE, '/pages/(?P<post_id>\d+)/preview', array(
			'methods' => 'GET', 'callback' => array( $this, 'preview' ), 'permission_callback' => $auth,
		) );
		register_rest_route( self::NAMESPACE, '/pages', array(
			'methods' => 'GET', 'callback' => array( $this, 'list_pages' ), 'permission_callback' => $auth,
		) );
	}

	public function health(): WP_REST_Response {
		$compat = Compatibility::probe();
		return new WP_REST_Response(
			array(
				'plugin'             => 'aiwp-wp-integration',
				'version'            => AIWP_WP_VERSION,
				'compatibility'      => $compat,
				'pocAdapterPreserved'=> true,
				'liveNativeEditTest' => 'pending_manual',
			),
			$compat['ready'] ? 200 : 503
		);
	}

	public function get_identity(): WP_REST_Response {
		return new WP_REST_Response( Site_Identity::get(), 200 );
	}

	public function set_identity( WP_REST_Request $request ): WP_REST_Response {
		$body = $request->get_json_params();
		if ( ! is_array( $body ) ) {
			return new WP_REST_Response( array( 'error' => 'JSON body required.' ), 400 );
		}
		$result = Site_Identity::set( $body );
		if ( is_wp_error( $result ) ) {
			return $this->error_response( $result );
		}
		return new WP_REST_Response( Site_Identity::get(), 200 );
	}

	public function registry(): WP_REST_Response {
		return new WP_REST_Response(
			array(
				'schemaVersion' => Component_Registry::SCHEMA_VERSION,
				'definitions'   => Component_Registry::definitions(),
				'summary'       => Component_Registry::catalogue_summary(),
			),
			200
		);
	}

	public function import_website( WP_REST_Request $request ): WP_REST_Response {
		$body = $request->get_json_params();
		if ( ! is_array( $body ) ) {
			return new WP_REST_Response( array( 'error' => 'JSON body required.' ), 400 );
		}
		$document = is_array( $body['website'] ?? null ) ? $body['website'] : $body;
		$context  = array(
			'client_id'  => (string) ( $body['client_id'] ?? '' ),
			'project_id' => (string) ( $body['project_id'] ?? '' ),
			'website_id' => (string) ( $body['website_id'] ?? ( $document['websiteId'] ?? '' ) ),
		);
		$result = ( new Website_Importer() )->import_as_drafts( $document, $context );
		if ( is_wp_error( $result ) ) {
			return $this->error_response( $result );
		}
		return new WP_REST_Response( $result, 201 );
	}

	public function update_page( WP_REST_Request $request ): WP_REST_Response {
		$post_id = (int) $request['post_id'];
		$body    = $request->get_json_params();
		if ( ! is_array( $body ) ) {
			return new WP_REST_Response( array( 'error' => 'JSON body required.' ), 400 );
		}
		$result = ( new Page_Updater() )->update_draft_page( $post_id, $body, array(
			'client_id'  => (string) ( $body['client_id'] ?? '' ),
			'project_id' => (string) ( $body['project_id'] ?? '' ),
		) );
		if ( is_wp_error( $result ) ) {
			return $this->error_response( $result );
		}
		return new WP_REST_Response( $result, 200 );
	}

	public function sync_assets( WP_REST_Request $request ): WP_REST_Response {
		$body = $request->get_json_params();
		$refs = is_array( $body['assetReferences'] ?? null ) ? $body['assetReferences'] : array();
		$result = ( new Asset_Mapper() )->map_assets( $refs );
		if ( is_wp_error( $result ) ) {
			return $this->error_response( $result );
		}
		return new WP_REST_Response( $result, 200 );
	}

	public function export_page( WP_REST_Request $request ): WP_REST_Response {
		$result = ( new Snapshot_Service() )->export_page( (int) $request['post_id'] );
		if ( is_wp_error( $result ) ) {
			return $this->error_response( $result );
		}
		return new WP_REST_Response( $result, 200 );
	}

	public function export_website( WP_REST_Request $request ): WP_REST_Response {
		$body = $request->get_json_params();
		$website_id = (string) ( $body['website_id'] ?? '' );
		if ( '' === $website_id ) {
			return new WP_REST_Response( array( 'error' => 'website_id required.' ), 400 );
		}
		$result = ( new Snapshot_Service() )->export_website_snapshot( $website_id );
		if ( is_wp_error( $result ) ) {
			return $this->error_response( $result );
		}
		return new WP_REST_Response( $result, 200 );
	}

	public function preview( WP_REST_Request $request ): WP_REST_Response {
		$result = ( new Preview_Service() )->preview_for_post( (int) $request['post_id'] );
		if ( is_wp_error( $result ) ) {
			return $this->error_response( $result );
		}
		return new WP_REST_Response( $result, 200 );
	}

	public function list_pages( WP_REST_Request $request ): WP_REST_Response {
		$website_id = (string) $request->get_param( 'website_id' );
		$args = array(
			'post_type'      => 'page',
			'post_status'    => array( 'draft', 'pending', 'private', 'publish' ),
			'posts_per_page' => 100,
		);
		if ( '' !== $website_id ) {
			$args['meta_key']   = \AIWP\WPIntegration\Adapters\Elementor_Adapter_Production::META_WEBSITE_ID;
			$args['meta_value'] = $website_id;
		}
		$query = new \WP_Query( $args );
		$items = array();
		foreach ( $query->posts as $post ) {
			$items[] = array(
				'postId'       => (int) $post->ID,
				'title'        => $post->post_title,
				'status'       => $post->post_status,
				'elementorUrl' => admin_url( 'post.php?post=' . (int) $post->ID . '&action=elementor' ),
				'previewUrl'   => get_preview_post_link( (int) $post->ID ),
				'clientId'     => get_post_meta( (int) $post->ID, \AIWP\WPIntegration\Adapters\Elementor_Adapter_Production::META_CLIENT_ID, true ),
				'projectId'    => get_post_meta( (int) $post->ID, \AIWP\WPIntegration\Adapters\Elementor_Adapter_Production::META_PROJECT_ID, true ),
			);
		}
		return new WP_REST_Response( array( 'items' => $items ), 200 );
	}

	private function error_response( \WP_Error $error ): WP_REST_Response {
		return new WP_REST_Response(
			array(
				'error' => array(
					'code'    => $error->get_error_code(),
					'message' => $error->get_error_message(),
				),
			),
			(int) ( $error->get_error_data()['status'] ?? 500 )
		);
	}
}
