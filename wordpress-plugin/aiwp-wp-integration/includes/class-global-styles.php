<?php
/**
 * Supported global styling from design tokens (Free-safe page CSS variables).
 *
 * @package AIWP_WP_Integration
 */

declare(strict_types=1);

namespace AIWP\WPIntegration;

final class Global_Styles {
	/**
	 * Apply limited design tokens as post meta CSS variables — not arbitrary PHP/CSS execution.
	 *
	 * @param array<string,mixed> $design_tokens Tokens.
	 */
	public static function apply_to_post( int $post_id, array $design_tokens ): array {
		$warnings = array();
		$colors   = is_array( $design_tokens['colors'] ?? null ) ? $design_tokens['colors'] : array();
		$safe     = array();
		foreach ( $colors as $key => $value ) {
			if ( ! is_string( $key ) || ! is_string( $value ) ) {
				continue;
			}
			if ( ! preg_match( '/^#[0-9a-fA-F]{3,8}$/', $value ) && ! preg_match( '/^rgb/', $value ) ) {
				$warnings[] = sprintf( 'Skipped unsafe color token "%s".', $key );
				continue;
			}
			$safe[ sanitize_key( $key ) ] = $value;
		}

		$css_vars = array();
		foreach ( $safe as $key => $value ) {
			$css_vars[] = sprintf( '--aiwp-color-%s:%s', $key, $value );
		}
		$css = $css_vars ? ( ':root{' . implode( ';', $css_vars ) . '}' ) : '';

		update_post_meta( $post_id, '_aiwp_design_tokens', $safe );
		update_post_meta( $post_id, '_aiwp_global_css', $css );

		// Elementor kit / site settings require Pro or Kit API — do not assume paid features.
		$warnings[] = 'Global styling limited to Free-safe CSS variables on the draft page; Elementor Kit sync requires verified Pro/Kit support.';

		return array(
			'appliedColors' => $safe,
			'warnings'      => $warnings,
		);
	}
}
