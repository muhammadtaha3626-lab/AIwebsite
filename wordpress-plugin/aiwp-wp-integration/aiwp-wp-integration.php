<?php
/**
 * Plugin Name: AIWP WordPress Integration
 * Description: Production-oriented bridge from validated website JSON to native Elementor draft pages. Extends the PoC adapter mappings; never wraps the whole site in an HTML widget; never executes arbitrary AI PHP.
 * Version: 1.0.0
 * Author: AI Website Production Platform
 * Requires at least: 6.0
 * Requires PHP: 8.0
 * Text Domain: aiwp-wp-integration
 *
 * @package AIWP_WP_Integration
 */

declare(strict_types=1);

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'AIWP_WP_VERSION', '1.0.0' );
define( 'AIWP_WP_PLUGIN_FILE', __FILE__ );
define( 'AIWP_WP_PLUGIN_DIR', plugin_dir_path( __FILE__ ) );
define( 'AIWP_WP_PLUGIN_URL', plugin_dir_url( __FILE__ ) );

require_once AIWP_WP_PLUGIN_DIR . 'includes/class-autoloader.php';
AIWP\WPIntegration\Autoloader::register();

add_action(
	'plugins_loaded',
	static function (): void {
		AIWP\WPIntegration\Plugin::instance()->init();
	}
);
