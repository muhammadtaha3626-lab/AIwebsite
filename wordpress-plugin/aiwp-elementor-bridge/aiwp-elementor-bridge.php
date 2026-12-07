<?php
/**
 * Plugin Name: AIWP Elementor Bridge (PoC)
 * Description: Converts platform website JSON into native Elementor structures for disposable staging PoC only. Never use on production without review.
 * Version: 0.1.0-poc
 * Author: AI Website Production Platform
 * Requires at least: 6.0
 * Requires PHP: 8.0
 * Text Domain: aiwp-elementor-bridge
 *
 * @package AIWP_Elementor_Bridge
 */

declare(strict_types=1);

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'AIWP_EB_VERSION', '0.1.0-poc' );
define( 'AIWP_EB_PLUGIN_FILE', __FILE__ );
define( 'AIWP_EB_PLUGIN_DIR', plugin_dir_path( __FILE__ ) );
define( 'AIWP_EB_PLUGIN_URL', plugin_dir_url( __FILE__ ) );

require_once AIWP_EB_PLUGIN_DIR . 'includes/class-autoloader.php';
AIWP\ElementorBridge\Autoloader::register();

add_action(
	'plugins_loaded',
	static function (): void {
		AIWP\ElementorBridge\Plugin::instance()->init();
	}
);
