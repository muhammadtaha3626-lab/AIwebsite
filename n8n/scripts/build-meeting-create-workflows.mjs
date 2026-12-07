/**
 * Generate workflows 49 (Zoom create) and 50 (Google Meet create via Calendar).
 *
 * Optional env:
 *   AIWP_ZOOM_OAUTH_CREDENTIAL_ID
 *   AIWP_GOOGLE_CALENDAR_OAUTH_CREDENTIAL_ID
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const signCode = fs.readFileSync(
  path.join(root, "docs", "SIGN_CALLBACK_CODE.js"),
  "utf8",
);

const zoomCredId =
  process.env.AIWP_ZOOM_OAUTH_CREDENTIAL_ID || "ZOOM_OAUTH_CREDENTIAL_ID";
const calendarCredId =
  process.env.AIWP_GOOGLE_CALENDAR_OAUTH_CREDENTIAL_ID ||
  "GOOGLE_CALENDAR_OAUTH_CREDENTIAL_ID";

const callbackCode = `const item = $input.first().json;
const rawBody = item.rawBody;
if (!rawBody || !item.signature || !item.timestamp) {
  throw new Error('Missing rawBody/signature/timestamp for callback');
}
const url = 'https://hurled-gerbil-promptly.ngrok-free.dev/api/webhooks/n8n/callback';
const response = await this.helpers.httpRequest({
  method: 'POST',
  url,
  headers: {
    'content-type': 'application/json',
    'x-aiwp-timestamp': item.timestamp,
    'x-aiwp-correlation-id': item.correlation_id || '',
    'x-aiwp-signature': item.signature,
    'ngrok-skip-browser-warning': 'true',
  },
  body: rawBody,
  returnFullResponse: true,
  ignoreHttpStatusErrors: true,
});
const statusCode = response.statusCode || response.status || 0;
const body =
  typeof response.body === 'string'
    ? response.body
    : JSON.stringify(response.body ?? {});
if (statusCode < 200 || statusCode >= 300) {
  throw new Error(
    'Callback failed HTTP ' + statusCode + ': ' + String(body).slice(0, 300),
  );
}
return [{ json: { callback_status_code: statusCode, callback_ok: true } }];
`;

function wfZoom() {
  const validate = `const root = $input.first().json;
const body = root.body || root;
const required = ['event_id','event_type','schema_version','correlation_id','idempotency_key','timestamp','payload'];
for (const key of required) {
  if (body[key] === undefined || body[key] === null || body[key] === '') {
    throw new Error('Missing envelope field: ' + key);
  }
}
if (body.schema_version !== '1.0.0') throw new Error('Unsupported schema_version');
if (body.event_type !== 'meeting.create.zoom') throw new Error('Unexpected event_type');
const payload = body.payload || {};
if (!payload.meeting_id) throw new Error('payload.meeting_id required');
if (!payload.title) throw new Error('payload.title required');
const ZOOM_MEETING_CREATE_BOUND = 'false';
const bound = ZOOM_MEETING_CREATE_BOUND === 'true';
if (!bound) {
  return [{ json: {
    envelope: body,
    blocked: true,
    reason: 'Zoom meeting create not_configured — bind Zoom OAuth on Create Zoom Meeting node, verify meeting:write scope, then set ZOOM_MEETING_CREATE_BOUND=true after a live create.',
    response: { accepted: true, blocked: true, provider: 'zoom', reason: 'Zoom meeting create not_configured' },
  }}];
}
return [{ json: { envelope: body, blocked: false, response: { accepted: true, blocked: false, provider: 'zoom' } } }];`;

  const buildCreateBody = `const item = $input.first().json;
if (item.blocked) return [{ json: item }];
const envelope = item.envelope;
const p = envelope.payload || {};
const start = p.meeting_at || new Date(Date.now() + 5 * 60 * 1000).toISOString();
const duration = Number(p.duration_minutes) > 0 ? Number(p.duration_minutes) : 60;
return [{ json: {
  ...item,
  zoomBody: {
    topic: String(p.title).slice(0, 200),
    type: 2,
    start_time: start,
    duration,
    timezone: p.timezone || 'UTC',
    agenda: p.agenda || '',
    settings: {
      join_before_host: true,
      waiting_room: false,
      mute_upon_entry: true,
      auto_recording: p.auto_recording || 'cloud',
      meeting_authentication: false,
    },
  },
}}];`;

  const assemble = `const guard = $('Guard Not Configured').first().json;
const envelope = guard.envelope;
const timestamp = new Date().toISOString();
if (guard.blocked) {
  return [{ json: {
    event_id: envelope.event_id,
    event_type: 'meeting.create.zoom',
    schema_version: '1.0.0',
    client_id: envelope.client_id ?? null,
    project_id: envelope.project_id ?? null,
    correlation_id: envelope.correlation_id,
    idempotency_key: envelope.idempotency_key,
    timestamp,
    status: 'failed',
    n8n_execution_id: $execution.id,
    error: { code: 'NOT_CONFIGURED', message: guard.reason },
    result: {
      meeting_id: envelope.payload?.meeting_id || null,
      provider: 'zoom',
      link_status: 'not_configured',
      note: guard.reason,
    },
  }}];
}
const zoom = $input.first().json || {};
const joinUrl = zoom.join_url || null;
const startUrl = zoom.start_url || null;
const externalId = zoom.id != null ? String(zoom.id) : null;
const ok = Boolean(joinUrl && externalId);
return [{ json: {
  event_id: envelope.event_id,
  event_type: 'meeting.create.zoom',
  schema_version: '1.0.0',
  client_id: envelope.client_id ?? null,
  project_id: envelope.project_id ?? null,
  correlation_id: envelope.correlation_id,
  idempotency_key: envelope.idempotency_key,
  timestamp,
  status: ok ? 'succeeded' : 'failed',
  n8n_execution_id: $execution.id,
  error: ok ? null : { code: 'ZOOM_CREATE_FAILED', message: zoom.message || 'Zoom create did not return join_url/id' },
  result: {
    meeting_id: envelope.payload?.meeting_id || null,
    provider: 'zoom',
    external_meeting_id: externalId,
    join_url: joinUrl,
    start_url: startUrl,
    host_email: zoom.host_email || null,
    link_status: ok ? 'ready' : 'failed',
    provider_meta: {
      uuid: zoom.uuid || null,
      password: zoom.password || null,
      auto_recording: zoom.settings?.auto_recording || null,
    },
  },
}}];`;

  return {
    name: "AIWP 49 Zoom Meeting Create",
    active: false,
    isArchived: false,
    nodes: [
      {
        id: "a4900000-0000-4000-8000-000000000001",
        name: "Webhook",
        type: "n8n-nodes-base.webhook",
        typeVersion: 2,
        position: [0, 0],
        webhookId: "a4900000-0000-4000-8000-0000000000f1",
        parameters: {
          httpMethod: "POST",
          path: "aiwp/zoom-meeting-create",
          responseMode: "responseNode",
          options: {},
        },
      },
      {
        id: "a4900000-0000-4000-8000-000000000002",
        name: "Guard Not Configured",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [240, 0],
        parameters: { jsCode: validate },
      },
      {
        id: "a4900000-0000-4000-8000-000000000003",
        name: "Respond Accepted",
        type: "n8n-nodes-base.respondToWebhook",
        typeVersion: 1.1,
        position: [500, -160],
        parameters: {
          respondWith: "json",
          responseBody:
            "={{ Object.assign({}, $json.response || { accepted: true, blocked: $json.blocked, provider: 'zoom' }, { executionId: $execution.id }) }}",
          options: {},
        },
      },
      {
        id: "a4900000-0000-4000-8000-00000000000a",
        name: "IF Bound",
        type: "n8n-nodes-base.if",
        typeVersion: 2,
        position: [500, 120],
        parameters: {
          conditions: {
            options: {
              caseSensitive: true,
              leftValue: "",
              typeValidation: "strict",
            },
            conditions: [
              {
                id: "blocked",
                leftValue: "={{ $json.blocked }}",
                rightValue: true,
                operator: { type: "boolean", operation: "true" },
              },
            ],
            combinator: "and",
          },
        },
      },
      {
        id: "a4900000-0000-4000-8000-000000000004",
        name: "Build Zoom Body",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [760, 220],
        parameters: { jsCode: buildCreateBody },
      },
      {
        id: "a4900000-0000-4000-8000-000000000005",
        name: "Create Zoom Meeting",
        type: "n8n-nodes-base.httpRequest",
        typeVersion: 4.2,
        position: [1020, 220],
        parameters: {
          method: "POST",
          url: "https://api.zoom.us/v2/users/me/meetings",
          authentication: "predefinedCredentialType",
          nodeCredentialType: "zoomOAuth2Api",
          sendHeaders: true,
          headerParameters: {
            parameters: [
              { name: "Content-Type", value: "application/json" },
              { name: "Accept", value: "application/json" },
            ],
          },
          sendBody: true,
          specifyBody: "json",
          jsonBody: "={{ JSON.stringify($json.zoomBody) }}",
          options: {
            timeout: 30000,
            response: { response: { neverError: true } },
          },
        },
        credentials: {
          zoomOAuth2Api: {
            id: zoomCredId,
            name: "Zoom account",
          },
        },
      },
      {
        id: "a4900000-0000-4000-8000-000000000006",
        name: "Assemble Callback",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [1280, 120],
        parameters: { jsCode: assemble },
      },
      {
        id: "a4900000-0000-4000-8000-000000000007",
        name: "Sign Callback Next.js",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [1540, 120],
        parameters: { jsCode: signCode },
        notesInFlow: true,
      },
      {
        id: "a4900000-0000-4000-8000-000000000008",
        name: "Callback Next.js",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [1800, 120],
        parameters: { jsCode: callbackCode },
        notesInFlow: true,
      },
      {
        id: "a4900000-0000-4000-8000-000000000009",
        name: "Notes",
        type: "n8n-nodes-base.stickyNote",
        typeVersion: 1,
        position: [-40, -280],
        parameters: {
          content:
            "## Zoom meeting create\nSet ZOOM_MEETING_CREATE_BOUND=true only after a live create returns join_url.\nBind Zoom OAuth on Create Zoom Meeting.\nSee docs/phases/MEETING_PROVIDER_ENABLEMENT.md",
          height: 220,
          width: 380,
        },
      },
    ],
    connections: {
      Webhook: {
        main: [[{ node: "Guard Not Configured", type: "main", index: 0 }]],
      },
      "Guard Not Configured": {
        main: [
          [
            { node: "Respond Accepted", type: "main", index: 0 },
            { node: "IF Bound", type: "main", index: 0 },
          ],
        ],
      },
      "IF Bound": {
        main: [
          [{ node: "Assemble Callback", type: "main", index: 0 }],
          [{ node: "Build Zoom Body", type: "main", index: 0 }],
        ],
      },
      "Build Zoom Body": {
        main: [[{ node: "Create Zoom Meeting", type: "main", index: 0 }]],
      },
      "Create Zoom Meeting": {
        main: [[{ node: "Assemble Callback", type: "main", index: 0 }]],
      },
      "Assemble Callback": {
        main: [[{ node: "Sign Callback Next.js", type: "main", index: 0 }]],
      },
      "Sign Callback Next.js": {
        main: [[{ node: "Callback Next.js", type: "main", index: 0 }]],
      },
    },
    settings: { executionOrder: "v1" },
    meta: {
      aiwp: {
        workflowKey: "49-zoom-meeting-create",
        schemaVersion: "1.0.0",
        targetN8nVersion: "1.72.x",
        webhookPath: "aiwp/zoom-meeting-create",
        disabledUntilConfigured: true,
      },
    },
    tags: [{ name: "aiwp-meetings" }],
  };
}

function wfMeet() {
  const validate = `const root = $input.first().json;
const body = root.body || root;
const required = ['event_id','event_type','schema_version','correlation_id','idempotency_key','timestamp','payload'];
for (const key of required) {
  if (body[key] === undefined || body[key] === null || body[key] === '') {
    throw new Error('Missing envelope field: ' + key);
  }
}
if (body.schema_version !== '1.0.0') throw new Error('Unsupported schema_version');
if (body.event_type !== 'meeting.create.google_meet') throw new Error('Unexpected event_type');
const payload = body.payload || {};
if (!payload.meeting_id) throw new Error('payload.meeting_id required');
if (!payload.title) throw new Error('payload.title required');
// Flip to 'true' only after Calendar OAuth is bound and one live create returns hangoutLink.
const GOOGLE_MEET_MEETING_CREATE_BOUND = 'false';
const bound = GOOGLE_MEET_MEETING_CREATE_BOUND === 'true';
if (!bound) {
  return [{ json: {
    envelope: body,
    blocked: true,
    reason: 'Google Meet create not_configured — bind Google Calendar OAuth (not Drive-only) on Create Calendar Event, enable Calendar+Meet APIs, then set GOOGLE_MEET_MEETING_CREATE_BOUND=true after a live create.',
    response: { accepted: true, blocked: true, provider: 'google_meet', reason: 'Google Meet create not_configured' },
  }}];
}
return [{ json: { envelope: body, blocked: false, response: { accepted: true, blocked: false, provider: 'google_meet' } } }];`;

  const buildCreateBody = `const item = $input.first().json;
if (item.blocked) return [{ json: item }];
const envelope = item.envelope;
const p = envelope.payload || {};
const startIso = p.meeting_at || new Date(Date.now() + 5 * 60 * 1000).toISOString();
const durationMin = Number(p.duration_minutes) > 0 ? Number(p.duration_minutes) : 60;
const startMs = Date.parse(startIso);
const endIso = new Date((Number.isFinite(startMs) ? startMs : Date.now()) + durationMin * 60 * 1000).toISOString();
const timezone = p.timezone || 'UTC';
const requestId = String(p.meeting_id || envelope.event_id || Date.now()).slice(0, 64);
return [{ json: {
  ...item,
  calendarBody: {
    summary: String(p.title).slice(0, 1024),
    description: p.agenda || '',
    start: { dateTime: startIso, timeZone: timezone },
    end: { dateTime: endIso, timeZone: timezone },
    conferenceData: {
      createRequest: {
        requestId,
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    },
  },
}}];`;

  const assemble = `const guard = $('Guard Not Configured').first().json;
const envelope = guard.envelope;
const timestamp = new Date().toISOString();
if (guard.blocked) {
  return [{ json: {
    event_id: envelope.event_id,
    event_type: 'meeting.create.google_meet',
    schema_version: '1.0.0',
    client_id: envelope.client_id ?? null,
    project_id: envelope.project_id ?? null,
    correlation_id: envelope.correlation_id,
    idempotency_key: envelope.idempotency_key,
    timestamp,
    status: 'failed',
    n8n_execution_id: $execution.id,
    error: { code: 'NOT_CONFIGURED', message: guard.reason },
    result: {
      meeting_id: envelope.payload?.meeting_id || null,
      provider: 'google_meet',
      link_status: 'not_configured',
      note: guard.reason,
    },
  }}];
}
const cal = $input.first().json || {};
const entryPoints = cal.conferenceData?.entryPoints || [];
const video = entryPoints.find((e) => e.entryPointType === 'video') || entryPoints[0];
const joinUrl = cal.hangoutLink || video?.uri || null;
const externalId = cal.id != null ? String(cal.id) : null;
const ok = Boolean(joinUrl && externalId);
return [{ json: {
  event_id: envelope.event_id,
  event_type: 'meeting.create.google_meet',
  schema_version: '1.0.0',
  client_id: envelope.client_id ?? null,
  project_id: envelope.project_id ?? null,
  correlation_id: envelope.correlation_id,
  idempotency_key: envelope.idempotency_key,
  timestamp,
  status: ok ? 'succeeded' : 'failed',
  n8n_execution_id: $execution.id,
  error: ok ? null : { code: 'MEET_CREATE_FAILED', message: cal.error?.message || cal.message || 'Calendar create did not return hangoutLink/id' },
  result: {
    meeting_id: envelope.payload?.meeting_id || null,
    provider: 'google_meet',
    external_meeting_id: externalId,
    join_url: joinUrl,
    start_url: joinUrl,
    host_email: cal.organizer?.email || cal.creator?.email || null,
    link_status: ok ? 'ready' : 'failed',
    provider_meta: {
      html_link: cal.htmlLink || null,
      conference_id: cal.conferenceData?.conferenceId || null,
      iCalUID: cal.iCalUID || null,
    },
  },
}}];`;

  return {
    name: "AIWP 50 Google Meet Meeting Create",
    active: false,
    isArchived: false,
    nodes: [
      {
        id: "a5000000-0000-4000-8000-000000000001",
        name: "Webhook",
        type: "n8n-nodes-base.webhook",
        typeVersion: 2,
        position: [0, 0],
        webhookId: "a5000000-0000-4000-8000-0000000000f1",
        parameters: {
          httpMethod: "POST",
          path: "aiwp/google-meet-meeting-create",
          responseMode: "responseNode",
          options: {},
        },
      },
      {
        id: "a5000000-0000-4000-8000-000000000002",
        name: "Guard Not Configured",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [240, 0],
        parameters: { jsCode: validate },
      },
      {
        id: "a5000000-0000-4000-8000-000000000003",
        name: "Respond Accepted",
        type: "n8n-nodes-base.respondToWebhook",
        typeVersion: 1.1,
        position: [500, -160],
        parameters: {
          respondWith: "json",
          responseBody:
            "={{ Object.assign({}, $json.response || { accepted: true, blocked: $json.blocked, provider: 'google_meet' }, { executionId: $execution.id }) }}",
          options: {},
        },
      },
      {
        id: "a5000000-0000-4000-8000-00000000000a",
        name: "IF Bound",
        type: "n8n-nodes-base.if",
        typeVersion: 2,
        position: [500, 120],
        parameters: {
          conditions: {
            options: {
              caseSensitive: true,
              leftValue: "",
              typeValidation: "strict",
            },
            conditions: [
              {
                id: "blocked",
                leftValue: "={{ $json.blocked }}",
                rightValue: true,
                operator: { type: "boolean", operation: "true" },
              },
            ],
            combinator: "and",
          },
        },
      },
      {
        id: "a5000000-0000-4000-8000-000000000004",
        name: "Build Calendar Body",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [760, 220],
        parameters: { jsCode: buildCreateBody },
      },
      {
        id: "a5000000-0000-4000-8000-000000000005",
        name: "Create Calendar Event",
        type: "n8n-nodes-base.httpRequest",
        typeVersion: 4.2,
        position: [1020, 220],
        parameters: {
          method: "POST",
          url: "https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=none",
          authentication: "predefinedCredentialType",
          nodeCredentialType: "googleCalendarOAuth2Api",
          sendHeaders: true,
          headerParameters: {
            parameters: [
              { name: "Content-Type", value: "application/json" },
              { name: "Accept", value: "application/json" },
            ],
          },
          sendBody: true,
          specifyBody: "json",
          jsonBody: "={{ JSON.stringify($json.calendarBody) }}",
          options: {
            timeout: 30000,
            response: { response: { neverError: true } },
          },
        },
        credentials: {
          googleCalendarOAuth2Api: {
            id: calendarCredId,
            name: "Google Calendar account",
          },
        },
      },
      {
        id: "a5000000-0000-4000-8000-000000000006",
        name: "Assemble Callback",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [1280, 120],
        parameters: { jsCode: assemble },
      },
      {
        id: "a5000000-0000-4000-8000-000000000007",
        name: "Sign Callback Next.js",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [1540, 120],
        parameters: { jsCode: signCode },
        notesInFlow: true,
      },
      {
        id: "a5000000-0000-4000-8000-000000000008",
        name: "Callback Next.js",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [1800, 120],
        parameters: { jsCode: callbackCode },
        notesInFlow: true,
      },
      {
        id: "a5000000-0000-4000-8000-000000000009",
        name: "Notes",
        type: "n8n-nodes-base.stickyNote",
        typeVersion: 1,
        position: [-40, -280],
        parameters: {
          content:
            "## Google Meet create\n1. Enable Calendar + Meet APIs (done).\n2. Create n8n credential type Google Calendar OAuth2 and reconnect with calendar.events scope.\n3. Bind it on Create Calendar Event.\n4. Set GOOGLE_MEET_MEETING_CREATE_BOUND=true only after live hangoutLink.\nDrive OAuth alone is not enough.",
          height: 260,
          width: 420,
        },
      },
    ],
    connections: {
      Webhook: {
        main: [[{ node: "Guard Not Configured", type: "main", index: 0 }]],
      },
      "Guard Not Configured": {
        main: [
          [
            { node: "Respond Accepted", type: "main", index: 0 },
            { node: "IF Bound", type: "main", index: 0 },
          ],
        ],
      },
      "IF Bound": {
        main: [
          [{ node: "Assemble Callback", type: "main", index: 0 }],
          [{ node: "Build Calendar Body", type: "main", index: 0 }],
        ],
      },
      "Build Calendar Body": {
        main: [[{ node: "Create Calendar Event", type: "main", index: 0 }]],
      },
      "Create Calendar Event": {
        main: [[{ node: "Assemble Callback", type: "main", index: 0 }]],
      },
      "Assemble Callback": {
        main: [[{ node: "Sign Callback Next.js", type: "main", index: 0 }]],
      },
      "Sign Callback Next.js": {
        main: [[{ node: "Callback Next.js", type: "main", index: 0 }]],
      },
    },
    settings: { executionOrder: "v1" },
    meta: {
      aiwp: {
        workflowKey: "50-google-meet-meeting-create",
        schemaVersion: "1.0.0",
        targetN8nVersion: "1.72.x",
        webhookPath: "aiwp/google-meet-meeting-create",
        disabledUntilConfigured: true,
      },
    },
    tags: [{ name: "aiwp-meetings" }],
  };
}

const outDir = path.join(root, "workflows");
fs.writeFileSync(
  path.join(outDir, "49-zoom-meeting-create.json"),
  JSON.stringify(wfZoom(), null, 2) + "\n",
);
fs.writeFileSync(
  path.join(outDir, "50-google-meet-meeting-create.json"),
  JSON.stringify(wfMeet(), null, 2) + "\n",
);
console.log("Wrote 49-zoom-meeting-create.json and 50-google-meet-meeting-create.json");
