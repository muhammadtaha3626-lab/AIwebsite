<?php
/**
 * CLI harness for disposable WordPress/Elementor PoC validation.
 *
 * Usage (from WordPress root with plugin active):
 *   wp eval-file wp-content/plugins/aiwp-elementor-bridge/bin/run-poc-harness.php
 *
 * Or with PHP CLI after bootstrapping wp-load.php:
 *   php wp-content/plugins/aiwp-elementor-bridge/bin/run-poc-harness.php
 *
 * @package AIWP_Elementor_Bridge
 */

declare(strict_types=1);

$report = array(
	'phase'          => 'elementor-poc',
	'startedAt'      => gmdate( 'c' ),
	'liveValidation' => 'blocked',
	'checks'         => array(),
);

$wp_load_candidates = array(
	dirname( __DIR__, 4 ) . '/wp-load.php', // typical: wp-content/plugins/plugin
	dirname( __DIR__, 5 ) . '/wp-load.php',
	getenv( 'AIWP_WP_LOAD' ) ?: '',
);

$loaded = false;
foreach ( $wp_load_candidates as $candidate ) {
	if ( is_string( $candidate ) && $candidate !== '' && is_readable( $candidate ) ) {
		require_once $candidate;
		$loaded = true;
		break;
	}
}

if ( ! $loaded ) {
	$report['checks'][] = array(
		'id'     => 'wordpress_bootstrap',
		'status' => 'blocked',
		'detail' => 'wp-load.php not found. Set AIWP_WP_LOAD or run via WP-CLI on a disposable staging site.',
	);
	fwrite( STDOUT, wp_json_encode( $report, JSON_PRETTY_PRINT ) . PHP_EOL );
	exit( 2 );
}

if ( ! defined( 'ABSPATH' ) ) {
	$report['checks'][] = array(
		'id'     => 'wordpress_bootstrap',
		'status' => 'blocked',
		'detail' => 'ABSPATH undefined after load attempt.',
	);
	fwrite( STDOUT, wp_json_encode( $report, JSON_PRETTY_PRINT ) . PHP_EOL );
	exit( 2 );
}

require_once dirname( __DIR__ ) . '/aiwp-elementor-bridge.php';

$compat = AIWP\ElementorBridge\Compatibility::probe();
$report['compatibility'] = $compat;

if ( ! $compat['ready'] ) {
	$report['checks'][] = array(
		'id'     => 'compatibility',
		'status' => 'blocked',
		'detail' => implode( '; ', $compat['blockers'] ),
	);
	fwrite( STDOUT, wp_json_encode( $report, JSON_PRETTY_PRINT ) . PHP_EOL );
	exit( 2 );
}

$fixture = dirname( __DIR__ ) . '/fixtures/poc-minimal.json';
$raw     = file_get_contents( $fixture );
$doc     = json_decode( (string) $raw, true );

$importer = new AIWP\ElementorBridge\Website_Importer();
$import   = $importer->import_page_as_draft( $doc, 0 );

if ( is_wp_error( $import ) ) {
	$report['checks'][] = array(
		'id'     => 'import_draft',
		'status' => 'failed',
		'detail' => $import->get_error_message(),
	);
	fwrite( STDOUT, wp_json_encode( $report, JSON_PRETTY_PRINT ) . PHP_EOL );
	exit( 1 );
}

$report['checks'][] = array(
	'id'     => 'import_draft',
	'status' => 'passed_api',
	'detail' => 'Draft created; visual Elementor checks still require manual confirmation.',
	'result' => $import,
);

$snapshots = new AIWP\ElementorBridge\Snapshot_Service();
$snapshot  = $snapshots->export( (int) $import['postId'] );
if ( is_wp_error( $snapshot ) ) {
	$report['checks'][] = array(
		'id'     => 'export_snapshot',
		'status' => 'failed',
		'detail' => $snapshot->get_error_message(),
	);
	fwrite( STDOUT, wp_json_encode( $report, JSON_PRETTY_PRINT ) . PHP_EOL );
	exit( 1 );
}

$report['checks'][] = array(
	'id'     => 'export_snapshot',
	'status' => 'passed_api',
	'detail' => 'Snapshot exported from draft meta.',
);

$restore = $snapshots->restore_to_new_draft( $snapshot, 'AIWP PoC Restored Draft' );
if ( is_wp_error( $restore ) ) {
	$report['checks'][] = array(
		'id'     => 'restore_snapshot',
		'status' => 'failed',
		'detail' => $restore->get_error_message(),
	);
	fwrite( STDOUT, wp_json_encode( $report, JSON_PRETTY_PRINT ) . PHP_EOL );
	exit( 1 );
}

$report['checks'][] = array(
	'id'     => 'restore_snapshot',
	'status' => 'passed_api',
	'detail' => 'Restored to new draft; Elementor editability requires manual confirmation.',
	'result' => $restore,
);

$report['liveValidation'] = 'api_harness_passed_manual_ui_pending';
$report['manualChecklist'] = array(
	'page_renders_correctly',
	'elementor_opens_page',
	'elements_visually_editable',
	'manual_changes_exportable',
	'snapshot_restored_editable',
);

fwrite( STDOUT, wp_json_encode( $report, JSON_PRETTY_PRINT ) . PHP_EOL );
exit( 0 );
