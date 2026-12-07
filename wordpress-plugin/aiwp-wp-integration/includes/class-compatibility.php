<?php
/**
 * WordPress / Elementor / dependency compatibility checks.
 *
 * @package AIWP_WP_Integration
 */

declare(strict_types=1);

namespace AIWP\WPIntegration;

final class Compatibility {
	/**
	 * @return array<string,mixed>
	 */
	public static function probe(): array {
		$blockers = array();
		$warnings = array();

		$wp_version = function_exists( 'get_bloginfo' ) ? (string) get_bloginfo( 'version' ) : null;
		if ( ! $wp_version ) {
			$blockers[] = 'WordPress is unavailable';
		}

		$elementor_version = null;
		$elementor_ready   = false;
		if ( defined( 'ELEMENTOR_VERSION' ) || class_exists( '\Elementor\Plugin' ) ) {
			$elementor_version = defined( 'ELEMENTOR_VERSION' ) ? (string) ELEMENTOR_VERSION : 'unknown';
			$elementor_ready   = true;
			if ( defined( 'ELEMENTOR_VERSION' ) && version_compare( (string) ELEMENTOR_VERSION, '3.0.0', '<' ) ) {
				$blockers[] = 'Elementor 3.0+ required for production adapter';
			}
		} else {
			$blockers[] = 'Elementor is not installed or active';
		}

		$pro_active  = defined( 'ELEMENTOR_PRO_VERSION' ) || class_exists( '\ElementorPro\Plugin' );
		$pro_version = defined( 'ELEMENTOR_PRO_VERSION' ) ? (string) ELEMENTOR_PRO_VERSION : null;
		if ( ! $pro_active ) {
			$warnings[] = 'Elementor Pro is not available — Pro-only widgets (forms, Theme Builder headers/footers) use Free-safe fallbacks.';
		}

		if ( version_compare( PHP_VERSION, '8.0.0', '<' ) ) {
			$blockers[] = 'PHP 8.0+ is required';
		}

		$identity = Site_Identity::get();
		if ( '' === $identity['site_key'] ) {
			$warnings[] = 'Site identity (client/project) is not configured yet.';
		}

		$containers_ok = true;
		if ( $elementor_ready && defined( 'ELEMENTOR_VERSION' ) && version_compare( (string) ELEMENTOR_VERSION, '3.6.0', '<' ) ) {
			$warnings[] = 'Elementor < 3.6 may lack containers; verify container support before import.';
			$containers_ok = false;
		}

		return array(
			'ready'              => array() === $blockers,
			'wordpress'          => $wp_version,
			'elementor'          => $elementor_version,
			'elementorPro'       => $pro_version,
			'elementorProActive' => $pro_active,
			'containersAvailable'=> $containers_ok,
			'php'                => PHP_VERSION,
			'blockers'           => $blockers,
			'warnings'           => $warnings,
			'siteIdentity'       => array(
				'configured'  => '' !== $identity['site_key'],
				'environment' => $identity['environment'],
				'client_id'   => $identity['client_id'] !== '' ? 'set' : '',
				'project_id'  => $identity['project_id'] !== '' ? 'set' : '',
			),
			'registry'           => Component_Registry::catalogue_summary(),
			'liveNativeEditTest' => 'pending_manual',
			'pocAdapterPreserved'=> true,
		);
	}
}
