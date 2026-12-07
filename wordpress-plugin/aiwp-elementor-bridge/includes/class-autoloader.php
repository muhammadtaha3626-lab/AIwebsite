<?php
/**
 * Simple autoloader for the PoC plugin.
 *
 * @package AIWP_Elementor_Bridge
 */

declare(strict_types=1);

namespace AIWP\ElementorBridge;

final class Autoloader {
	public static function register(): void {
		spl_autoload_register( array( self::class, 'load' ) );
	}

	public static function load( string $class ): void {
		$prefix = __NAMESPACE__ . '\\';
		if ( strncmp( $prefix, $class, strlen( $prefix ) ) !== 0 ) {
			return;
		}

		$relative = substr( $class, strlen( $prefix ) );
		$parts    = explode( '\\', $relative );
		$class_bit = array_pop( $parts );
		$dir       = AIWP_EB_PLUGIN_DIR . 'includes/';

		if ( array() !== $parts ) {
			$dir .= strtolower( implode( '/', $parts ) ) . '/';
		}

		$filename = 'class-' . strtolower( str_replace( '_', '-', $class_bit ) ) . '.php';
		$path     = $dir . $filename;

		if ( is_readable( $path ) ) {
			require_once $path;
		}
	}
}
