<?php
/**
 * Production plugin bootstrap.
 *
 * @package AIWP_WP_Integration
 */

declare(strict_types=1);

namespace AIWP\WPIntegration;

final class Plugin {
	private static ?self $instance = null;

	public static function instance(): self {
		if ( null === self::$instance ) {
			self::$instance = new self();
		}
		return self::$instance;
	}

	public function init(): void {
		add_action( 'rest_api_init', array( $this, 'register_rest' ) );
		add_action( 'admin_notices', array( $this, 'admin_environment_notice' ) );
		add_action( 'admin_menu', array( $this, 'admin_menu' ) );
		Change_Capture::register_hooks();
	}

	public function register_rest(): void {
		( new Rest_Controller() )->register_routes();
	}

	public function admin_menu(): void {
		add_options_page(
			'AIWP Integration',
			'AIWP Integration',
			'manage_options',
			'aiwp-wp-integration',
			array( $this, 'render_settings' )
		);
	}

	public function render_settings(): void {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}
		$identity = Site_Identity::get();
		$compat   = Compatibility::probe();
		echo '<div class="wrap"><h1>AIWP WordPress Integration</h1>';
		echo '<p>Production bridge for validated website JSON → native Elementor <strong>draft</strong> pages. PoC adapter mappings preserved. Never wraps the whole site in an HTML widget.</p>';
		echo '<h2>Compatibility</h2><pre style="background:#fff;padding:12px;border:1px solid #ccd0d4;">';
		echo esc_html( wp_json_encode( $compat, JSON_PRETTY_PRINT ) );
		echo '</pre>';
		echo '<h2>Site identity</h2><pre style="background:#fff;padding:12px;border:1px solid #ccd0d4;">';
		echo esc_html( wp_json_encode( $identity, JSON_PRETTY_PRINT ) );
		echo '</pre>';
		echo '<p>Configure identity via REST <code>POST /wp-json/aiwp-wp/v1/identity</code>. Set <code>AIWP_WP_HMAC_SECRET</code> in wp-config.</p>';
		echo '<p><strong>Live native Elementor edit test:</strong> pending_manual — complete checklist in docs/MANUAL_NATIVE_EDIT.md</p>';
		echo '</div>';
	}

	public function admin_environment_notice(): void {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}
		$status = Compatibility::probe();
		if ( $status['ready'] ) {
			return;
		}
		echo '<div class="notice notice-warning"><p>';
		echo esc_html(
			sprintf(
				'AIWP WP Integration is not ready: %s',
				implode( '; ', $status['blockers'] )
			)
		);
		echo '</p></div>';
	}
}
