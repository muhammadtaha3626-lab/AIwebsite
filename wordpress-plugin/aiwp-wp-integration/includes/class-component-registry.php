<?php
/**
 * Controlled component registry — Free vs Pro/third-party dependency gates.
 *
 * @package AIWP_WP_Integration
 */

declare(strict_types=1);

namespace AIWP\WPIntegration;

final class Component_Registry {
	public const SCHEMA_VERSION = '1.0.0';

	/**
	 * @return array<string,array<string,mixed>>
	 */
	public static function definitions(): array {
		return array(
			'container'     => array(
				'status'           => 'supported',
				'elementor'        => array( 'elType' => 'container' ),
				'requires_pro'     => false,
				'requires_plugin'  => array(),
			),
			'heading'       => array(
				'status'           => 'supported',
				'elementor'        => array( 'widgetType' => 'heading' ),
				'requires_pro'     => false,
				'requires_plugin'  => array(),
			),
			'text'          => array(
				'status'           => 'supported',
				'elementor'        => array( 'widgetType' => 'text-editor' ),
				'requires_pro'     => false,
				'requires_plugin'  => array(),
			),
			'image'         => array(
				'status'           => 'supported',
				'elementor'        => array( 'widgetType' => 'image' ),
				'requires_pro'     => false,
				'requires_plugin'  => array(),
			),
			'button'        => array(
				'status'           => 'supported',
				'elementor'        => array( 'widgetType' => 'button' ),
				'requires_pro'     => false,
				'requires_plugin'  => array(),
			),
			'hero'          => array(
				'status'           => 'supported',
				'elementor'        => array( 'composite' => 'container+heading+text+button+image' ),
				'requires_pro'     => false,
				'requires_plugin'  => array(),
				'notes'            => 'Expanded to Free primitives; not a Pro hero widget.',
			),
			'services'      => array(
				'status'           => 'supported',
				'elementor'        => array( 'composite' => 'container+heading+text' ),
				'requires_pro'     => false,
				'requires_plugin'  => array(),
			),
			'testimonials'  => array(
				'status'           => 'supported',
				'elementor'        => array( 'composite' => 'container+heading+text' ),
				'requires_pro'     => false,
				'requires_plugin'  => array(),
			),
			'cta'           => array(
				'status'           => 'supported',
				'elementor'        => array( 'composite' => 'container+heading+button' ),
				'requires_pro'     => false,
				'requires_plugin'  => array(),
			),
			'navigation'    => array(
				'status'           => 'supported',
				'elementor'        => array( 'widgetType' => 'nav-menu', 'fallback' => 'button_row' ),
				'requires_pro'     => false,
				'requires_plugin'  => array(),
				'notes'            => 'Uses Free-safe button row unless nav-menu widget is available.',
			),
			'header'        => array(
				'status'           => 'conditional',
				'elementor'        => array( 'composite' => 'container' ),
				'requires_pro'     => false,
				'requires_theme_builder' => true,
				'notes'            => 'Mapped as a draft page section container; Theme Builder header templates need Elementor Pro.',
			),
			'footer'        => array(
				'status'           => 'conditional',
				'elementor'        => array( 'composite' => 'container' ),
				'requires_pro'     => false,
				'requires_theme_builder' => true,
				'notes'            => 'Mapped as a draft page section container; Theme Builder footer templates need Elementor Pro.',
			),
			'contact_form'  => array(
				'status'           => 'conditional',
				'elementor'        => array( 'widgetType' => 'form' ),
				'requires_pro'     => true,
				'requires_plugin'  => array( 'elementor-pro' ),
				'fallback'         => 'contact_form_placeholder',
				'notes'            => 'Elementor Pro Form only when Pro is active; otherwise Free-safe placeholder CTA.',
			),
			'html_embed'    => array(
				'status'           => 'unsupported',
				'forbidden'        => true,
				'notes'            => 'Never map whole site or arbitrary HTML/PHP into an HTML widget.',
			),
			'script'        => array(
				'status'           => 'unsupported',
				'forbidden'        => true,
			),
			'custom_code'   => array(
				'status'           => 'unsupported',
				'forbidden'        => true,
			),
			'raw_html'      => array(
				'status'           => 'unsupported',
				'forbidden'        => true,
			),
		);
	}

	public static function is_forbidden( string $type ): bool {
		$def = self::definitions()[ $type ] ?? null;
		return is_array( $def ) && ! empty( $def['forbidden'] );
	}

	public static function is_known( string $type ): bool {
		return isset( self::definitions()[ $type ] );
	}

	/**
	 * Dependency validation before mapping a type.
	 *
	 * @return array{ok:bool,warnings:array<int,string>,use_fallback:?string}
	 */
	public static function validate_dependencies( string $type ): array {
		$def = self::definitions()[ $type ] ?? null;
		$warnings = array();
		if ( ! is_array( $def ) ) {
			return array(
				'ok'          => false,
				'warnings'    => array( sprintf( 'Unknown component type "%s".', $type ) ),
				'use_fallback' => null,
			);
		}
		if ( ! empty( $def['forbidden'] ) ) {
			return array(
				'ok'          => false,
				'warnings'    => array( sprintf( 'Forbidden component type "%s".', $type ) ),
				'use_fallback' => null,
			);
		}

		$pro_active = defined( 'ELEMENTOR_PRO_VERSION' ) || class_exists( '\ElementorPro\Plugin' );

		if ( ! empty( $def['requires_pro'] ) && ! $pro_active ) {
			$fallback = isset( $def['fallback'] ) ? (string) $def['fallback'] : null;
			$warnings[] = sprintf(
				'Component "%s" prefers Elementor Pro which is not available; %s.',
				$type,
				$fallback ? 'using Free-safe fallback' : 'skipping paid widget'
			);
			return array(
				'ok'           => null !== $fallback,
				'warnings'     => $warnings,
				'use_fallback' => $fallback,
			);
		}

		if ( ! empty( $def['requires_theme_builder'] ) && ! $pro_active ) {
			$warnings[] = sprintf(
				'Component "%s" Theme Builder association requires Elementor Pro; mapping as page section container only.',
				$type
			);
		}

		return array(
			'ok'           => true,
			'warnings'     => $warnings,
			'use_fallback' => null,
		);
	}

	/**
	 * @return array{supported:array<int,string>,conditional:array<int,string>,unsupported:array<int,string>}
	 */
	public static function catalogue_summary(): array {
		$supported = array();
		$conditional = array();
		$unsupported = array();
		foreach ( self::definitions() as $type => $def ) {
			$status = (string) ( $def['status'] ?? 'unsupported' );
			if ( 'supported' === $status ) {
				$supported[] = $type;
			} elseif ( 'conditional' === $status ) {
				$conditional[] = $type;
			} else {
				$unsupported[] = $type;
			}
		}
		return compact( 'supported', 'conditional', 'unsupported' );
	}
}
