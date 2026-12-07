<?php
/**
 * Simple classmap autoloader for AIWP\WPIntegration.
 *
 * @package AIWP_WP_Integration
 */

declare(strict_types=1);

namespace AIWP\WPIntegration;

final class Autoloader {
	/** @var array<string,string> */
	private static array $map = array(
		__NAMESPACE__ . '\\Plugin'                      => 'class-plugin.php',
		__NAMESPACE__ . '\\Auth'                        => 'class-auth.php',
		__NAMESPACE__ . '\\Site_Identity'               => 'class-site-identity.php',
		__NAMESPACE__ . '\\Compatibility'               => 'class-compatibility.php',
		__NAMESPACE__ . '\\Component_Registry'          => 'class-component-registry.php',
		__NAMESPACE__ . '\\Schema_Validator'            => 'class-schema-validator.php',
		__NAMESPACE__ . '\\Rest_Controller'             => 'class-rest-controller.php',
		__NAMESPACE__ . '\\Website_Importer'            => 'class-website-importer.php',
		__NAMESPACE__ . '\\Page_Updater'                => 'class-page-updater.php',
		__NAMESPACE__ . '\\Asset_Mapper'                => 'class-asset-mapper.php',
		__NAMESPACE__ . '\\Snapshot_Service'            => 'class-snapshot-service.php',
		__NAMESPACE__ . '\\Preview_Service'             => 'class-preview-service.php',
		__NAMESPACE__ . '\\Global_Styles'               => 'class-global-styles.php',
		__NAMESPACE__ . '\\Change_Capture'              => 'class-change-capture.php',
		__NAMESPACE__ . '\\Adapters\\Elementor_Adapter_Interface' => 'adapters/class-elementor-adapter-interface.php',
		__NAMESPACE__ . '\\Adapters\\Elementor_Adapter_Production' => 'adapters/class-elementor-adapter-production.php',
	);

	public static function register(): void {
		spl_autoload_register( array( self::class, 'load' ) );
	}

	public static function load( string $class ): void {
		if ( ! isset( self::$map[ $class ] ) ) {
			return;
		}
		$path = AIWP_WP_PLUGIN_DIR . 'includes/' . self::$map[ $class ];
		if ( is_readable( $path ) ) {
			require_once $path;
		}
	}
}
