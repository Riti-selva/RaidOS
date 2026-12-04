# RaidOS API

Base URL: `http://127.0.0.1:8000`. Interactive docs: **http://127.0.0.1:8000/docs**.

Errors return `{"detail": "..."}`: 400 for domain validation, 404 when something is not found, 409 for a conflicting state, 422 when the request schema is invalid.

## Workflows
| Method | Path | Body / notes |
|---|---|---|
| GET | `/api/workflows` | list |
| POST | `/api/workflows` | `{name, description, graph:{nodes,edges}}` → v1 |
| GET | `/api/workflows/{id}` | |
| PUT | `/api/workflows/{id}` | same body → **new immutable version** |
| GET | `/api/workflows/{id}/versions` | |
| GET | `/api/workflows/node-types` | step contracts |

## Executions
| Method | Path | Notes |
|---|---|---|
| GET | `/api/executions` | history (`?include_chaos=true`) |
| GET | `/api/executions/active` | active (or latest) execution snapshot |
| POST | `/api/executions/start` | `{workflow_id, reset_simulator}` · 409 if one is active |
| POST | `/api/executions/{id}/pause` | |
| POST | `/api/executions/{id}/resume` | reconciles first, returns the decision |
| POST | `/api/executions/{id}/stop` | |
| POST | `/api/executions/{id}/confirm` | approve a sensitive simulated operation |
| GET | `/api/executions/{id}` | full snapshot (steps, session, simulator, logs) |
| GET | `/api/executions/{id}/journal` | all steps + recovery events |
| POST | `/api/executions/emergency-stop` | stop everything |
| POST | `/api/executions/restart-backend` | drop workers + startup recovery |

## Session continuity
| Method | Path | Notes |
|---|---|---|
| GET | `/api/sessions` | recent sessions |
| GET | `/api/sessions/{id}` | session + recovery history |
| POST | `/api/sessions/{id}/disconnect` | cut the simulator link |
| POST | `/api/sessions/{id}/reconnect` | restore + run the 3-case check |
| POST | `/api/sessions/{id}/set-status` | `{status: ACTIVE|ENDED|UNKNOWN}`: what the server reports |

## Simulator
| Method | Path | Notes |
|---|---|---|
| GET | `/api/simulator/state` | |
| POST | `/api/simulator/action` | `{event: network_down|network_up|popup|low_loot|delay_response|advance_time}` |
| POST | `/api/simulator/reset` | `{seed?}` · 409 while an execution is active |

## Chaos lab
| Method | Path | Notes |
|---|---|---|
| GET | `/api/chaos/scenarios` | |
| POST | `/api/chaos/inject` | `{chaos_type, execution_id?}`: live if id given, else replay |
| POST | `/api/chaos/replay` | `{chaos_type}` → report |
| POST | `/api/chaos/replay-all` | runs all 14 scenarios |
| GET | `/api/chaos/history` | |

`chaos_type`: `network_disconnect, backend_restart, worker_interruption, delayed_response, unexpected_popup, low_loot, unknown_state, conflicting_journal, deploy_rejected, dry_spell, server_maintenance, session_active, session_ended, session_unknown`.

## Autopilot
| Method | Path | Notes |
|---|---|---|
| GET | `/api/autopilot/schedules` | list |
| POST | `/api/autopilot/schedules` | `{name, workflow_id, mode: once/every, interval_minutes, sessions_total, start_at?}` |
| POST | `/api/autopilot/schedules/{id}/toggle` | pause / resume |
| POST | `/api/autopilot/schedules/{id}/run-now` | start the next session now |
| DELETE | `/api/autopilot/schedules/{id}` | |

## Templates and reports
| Method | Path | Notes |
|---|---|---|
| GET | `/api/workflows/templates` | ready-made workflows |
| POST | `/api/workflows/from-template/{key}` | create a workflow from a template |
| GET | `/api/executions/{id}/report` | run report: raids, loot, decisions, automation value, duplicate check |
| GET | `/api/dashboard/adapters` | game adapters (simulator active, vision planned) |

## Dashboard
`GET /api/dashboard/stats`, `GET /api/dashboard/recent-executions`

## WebSocket
`/ws/executions/{execution_id}` or `/ws/executions/live` (follows the active execution).
Each message is `{"type": "execution_update", "data": <same shape as GET /api/executions/{id}>}`.
