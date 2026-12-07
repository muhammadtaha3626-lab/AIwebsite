<?php
/**
 * Plugin bootstrap.
 *
 * @package AIWP_Elementor_Bridge
 */

declare(strict_types=1);

namespace AIWP\ElementorBridge;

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
	}

	public function register_rest(): void {
		( new Rest_Controller() )->register_routes();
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
				/* translators: %s: reason list */
				__( 'AIWP Elementor Bridge PoC is not ready: %s', 'aiwp-elementor-bridge' ),
				implode( '; ', $status['blockers'] )
			)
		);
		echo '</p></div>';
	}
}
