<?php
/**
 * Environment compatibility probe for disposable staging only.
 *
 * @package AIWP_Elementor_Bridge
 */

declare(strict_types=1);

namespace AIWP\ElementorBridge;

final class Compatibility {
	/**
	 * @return array{ready:bool,wordpress:?string,elementor:?string,php:string,blockers:array<int,string>}
	 */
	public static function probe(): array {
		$blockers = array();

		$wp_version = defined( 'get_bloginfo' ) || function_exists( 'get_bloginfo' )
			? (string) get_bloginfo( 'version' )
			: null;

		if ( ! $wp_version ) {
			$blockers[] = 'WordPress is unavailable';
		}

		$elementor_version = null;
		if ( defined( 'ELEMENTOR_VERSION' ) ) {
			$elementor_version = (string) ELEMENTOR_VERSION;
		} elseif ( ! did_action( 'elementor/loaded' ) && ! class_exists( '\Elementor\Plugin' ) ) {
			$blockers[] = 'Elementor is not installed or active';
		} elseif ( class_exists( '\Elementor\Plugin' ) ) {
			$elementor_version = defined( 'ELEMENTOR_VERSION' ) ? (string) ELEMENTOR_VERSION : 'unknown';
		}

		if ( version_compare( PHP_VERSION, '8.0.0', '<' ) ) {
			$blockers[] = 'PHP 8.0+ is required';
		}

		return array(
			'ready'     => array() === $blockers,
			'wordpress' => $wp_version,
			'elementor' => $elementor_version,
			'php'       => PHP_VERSION,
			'blockers'  => $blockers,
		);
	}
}
