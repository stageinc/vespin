import {
  type CustomMcpCredentialOwner,
  type KeyRing,
  openCustomMcpCredential,
  type SealedCustomMcpCredential,
  sealCustomMcpCredential,
} from "@repo/database/models/provider-key-seal";
import { CUSTOM_MCP_AUTH } from "@repo/features/custom-mcp-wire";
import { Option, Redacted, Result, Schema } from "effect";

const HeaderCredentialSchema = Schema.Struct({
  kind: Schema.Literal(CUSTOM_MCP_AUTH.HEADER),
  header: Schema.String,
  value: Schema.String,
});

const Strings = Schema.mutable(Schema.Array(Schema.String));

const OAuthClientSchema = Schema.Struct({
  client_id: Schema.String,
  client_secret: Schema.optional(Schema.String),
  client_id_issued_at: Schema.optional(Schema.Number),
  client_secret_expires_at: Schema.optional(Schema.Number),
  issuer: Schema.optional(Schema.String),
  redirect_uris: Schema.optional(Strings),
  token_endpoint_auth_method: Schema.optional(Schema.String),
  grant_types: Schema.optional(Strings),
  response_types: Schema.optional(Strings),
  application_type: Schema.optional(Schema.String),
  client_name: Schema.optional(Schema.String),
  client_uri: Schema.optional(Schema.String),
  logo_uri: Schema.optional(Schema.String),
  scope: Schema.optional(Schema.String),
  contacts: Schema.optional(Strings),
  tos_uri: Schema.optional(Schema.String),
  policy_uri: Schema.optional(Schema.String),
  jwks_uri: Schema.optional(Schema.String),
  jwks: Schema.optional(Schema.Unknown),
  software_id: Schema.optional(Schema.String),
  software_version: Schema.optional(Schema.String),
  software_statement: Schema.optional(Schema.String),
});

const OAuthTokensSchema = Schema.Struct({
  access_token: Schema.String,
  id_token: Schema.optional(Schema.String),
  token_type: Schema.String,
  expires_in: Schema.optional(Schema.Number),
  scope: Schema.optional(Schema.String),
  refresh_token: Schema.optional(Schema.String),
  issuer: Schema.optional(Schema.String),
});

const OAuthCredentialSchema = Schema.Struct({
  kind: Schema.Literal(CUSTOM_MCP_AUTH.OAUTH),
  redirectUrl: Schema.String,
  pastedClient: Schema.Boolean,
  client: Schema.optionalKey(OAuthClientSchema),
  tokens: Schema.optionalKey(OAuthTokensSchema),
  issuedAt: Schema.optionalKey(Schema.Number),
  codeVerifier: Schema.optionalKey(Schema.String),
  authorizationUrl: Schema.optionalKey(Schema.String),
});

const CustomMcpCredentialSchema = Schema.Union([HeaderCredentialSchema, OAuthCredentialSchema]);

export type CustomMcpHeaderCredential = typeof HeaderCredentialSchema.Type;

export type CustomMcpOAuthCredential = typeof OAuthCredentialSchema.Type;

export type CustomMcpCredential = typeof CustomMcpCredentialSchema.Type;

const encode = Schema.encodeSync(Schema.fromJsonString(CustomMcpCredentialSchema));

const decode = Schema.decodeUnknownOption(Schema.fromJsonString(CustomMcpCredentialSchema));

export function sealCredential(
  ring: KeyRing,
  owner: CustomMcpCredentialOwner,
  credential: CustomMcpCredential,
): SealedCustomMcpCredential {
  return sealCustomMcpCredential(ring, owner, Redacted.make(encode(credential)));
}

export function openCredential(
  ring: KeyRing,
  owner: CustomMcpCredentialOwner,
  sealed: SealedCustomMcpCredential,
): Option.Option<CustomMcpCredential> {
  const opened = openCustomMcpCredential(ring, owner, sealed);

  return Result.isFailure(opened) ? Option.none() : decode(Redacted.value(opened.success));
}

export function sealedOwnerOf(row: {
  readonly userId: string;
  readonly sealedServerId: string;
}): CustomMcpCredentialOwner {
  return { userId: row.userId, serverId: row.sealedServerId };
}
