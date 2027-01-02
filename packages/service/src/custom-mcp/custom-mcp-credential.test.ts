import { randomUUID } from "node:crypto";
import { parseKeyRing, sealCustomMcpCredential } from "@repo/database/models/provider-key-seal";
import { CUSTOM_MCP_AUTH } from "@repo/features/custom-mcp-wire";
import { Option, Redacted, Result } from "effect";
import { describe, expect, it } from "vitest";
import { AGENT_KEY_RING } from "../testing/agent-credentials.js";
import {
  type CustomMcpCredential,
  openCredential,
  sealCredential,
} from "./custom-mcp-credential.js";

const ring = Result.getOrThrow(parseKeyRing(AGENT_KEY_RING));

const owner = { userId: randomUUID(), serverId: randomUUID() };

const OAUTH = {
  kind: CUSTOM_MCP_AUTH.OAUTH,
  redirectUrl: "https://vespin.example/connected",
  pastedClient: false,
} as const;

function opened(json: string) {
  return openCredential(ring, owner, sealCustomMcpCredential(ring, owner, Redacted.make(json)));
}

describe("custom MCP credentials", () => {
  it("reads back each stored OAuth shape", () => {
    const credentials: CustomMcpCredential[] = [
      { ...OAUTH, pastedClient: true, client: { client_id: "own", client_secret: "secret" } },
      {
        ...OAUTH,
        client: {
          client_id: "registered",
          client_id_issued_at: 1_700_000_000,
          issuer: "https://auth.example",
          redirect_uris: [OAUTH.redirectUrl],
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
          token_endpoint_auth_method: "none",
          client_name: "Vespin",
        },
        tokens: {
          access_token: "access",
          token_type: "Bearer",
          expires_in: 3600,
          refresh_token: "refresh",
          scope: "read",
          issuer: "https://auth.example",
        },
        issuedAt: 1_700_000_000_000,
      },
      { ...OAUTH, codeVerifier: "verifier", authorizationUrl: "https://auth.example/authorize" },
    ];

    for (const credential of credentials) {
      expect(
        Option.getOrThrow(openCredential(ring, owner, sealCredential(ring, owner, credential))),
      ).toEqual(credential);
    }
  });

  it("reads a client that carries fields beyond the SDK's", () => {
    const read = opened(
      JSON.stringify({
        ...OAUTH,
        client: { client_id: "registered", registration_client_uri: "x" },
      }),
    );

    expect(Option.getOrThrow(read)).toEqual({ ...OAUTH, client: { client_id: "registered" } });
  });

  it("refuses a client or grant that is not the SDK's shape", () => {
    for (const malformed of [
      { ...OAUTH, client: { client_secret: "secret" } },
      { ...OAUTH, client: "own" },
      { ...OAUTH, tokens: { token_type: "Bearer" } },
      { ...OAUTH, tokens: { access_token: "access" } },
      { ...OAUTH, tokens: { access_token: "access", token_type: "Bearer", expires_in: "3600" } },
    ]) {
      expect(Option.isNone(opened(JSON.stringify(malformed)))).toBe(true);
    }
  });
});
