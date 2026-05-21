#!/bin/bash
#
# Keycloak Realm Setup for MCP Server
#
# This script creates a Keycloak realm, client, and test user
# for use with the MCP server's OAuth 2.1 authentication.
#
# Prerequisites:
#   - Keycloak running on http://localhost:8080 (docker compose up keycloak)
#   - curl installed
#
# Usage:
#   chmod +x scripts/setup-keycloak.sh
#   ./scripts/setup-keycloak.sh

set -e

KEYCLOAK_URL="http://localhost:8080"
ADMIN_USER="admin"
ADMIN_PASS="admin"
REALM="mcp"
CLIENT_ID="mcp-client"
CLIENT_SECRET="mcp-client-secret"
TEST_USER="mcpuser"
TEST_PASS="mcppass"

echo "🔑 Setting up Keycloak for MCP Server..."
echo ""

# Wait for Keycloak to be ready
echo "⏳ Waiting for Keycloak to be ready..."
until curl -sf "$KEYCLOAK_URL/health/ready" > /dev/null 2>&1; do
  sleep 2
done
echo "✅ Keycloak is ready"

# Get admin token
echo "🔐 Getting admin token..."
ADMIN_TOKEN=$(curl -sf -X POST "$KEYCLOAK_URL/realms/master/protocol/openid-connect/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "username=$ADMIN_USER" \
  -d "password=$ADMIN_PASS" \
  -d "grant_type=password" \
  -d "client_id=admin-cli" | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

if [ -z "$ADMIN_TOKEN" ]; then
  echo "❌ Failed to get admin token. Is Keycloak running?"
  exit 1
fi
echo "✅ Got admin token"

# Create realm
echo "🏰 Creating realm '$REALM'..."
curl -sf -X POST "$KEYCLOAK_URL/admin/realms" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{
    \"realm\": \"$REALM\",
    \"enabled\": true,
    \"registrationAllowed\": true,
    \"clientRegistrationAllowed\": true
  }" || echo "   (realm may already exist)"
echo "✅ Realm ready"

# Create client scopes for MCP
echo "📋 Creating MCP client scopes..."
for SCOPE in "mcp:tools" "mcp:resources" "mcp:prompts"; do
  curl -sf -X POST "$KEYCLOAK_URL/admin/realms/$REALM/client-scopes" \
    -H "Authorization: Bearer $ADMIN_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{
      \"name\": \"$SCOPE\",
      \"protocol\": \"openid-connect\",
      \"attributes\": {
        \"include.in.token.scope\": \"true\"
      }
    }" 2>/dev/null || true
done
echo "✅ Client scopes ready"

# Create client (confidential, supports auth code + PKCE + client credentials)
echo "🖥️  Creating client '$CLIENT_ID'..."
curl -sf -X POST "$KEYCLOAK_URL/admin/realms/$REALM/clients" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{
    \"clientId\": \"$CLIENT_ID\",
    \"secret\": \"$CLIENT_SECRET\",
    \"enabled\": true,
    \"publicClient\": false,
    \"standardFlowEnabled\": true,
    \"directAccessGrantsEnabled\": true,
    \"serviceAccountsEnabled\": true,
    \"authorizationServicesEnabled\": false,
    \"redirectUris\": [\"http://localhost:*\", \"http://127.0.0.1:*\"],
    \"webOrigins\": [\"*\"],
    \"attributes\": {
      \"pkce.code.challenge.method\": \"S256\",
      \"oauth2.device.authorization.grant.enabled\": \"true\"
    }
  }" || echo "   (client may already exist)"
echo "✅ Client ready"

# Create test user
echo "👤 Creating test user '$TEST_USER'..."
curl -sf -X POST "$KEYCLOAK_URL/admin/realms/$REALM/users" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{
    \"username\": \"$TEST_USER\",
    \"enabled\": true,
    \"emailVerified\": true,
    \"email\": \"$TEST_USER@example.com\",
    \"credentials\": [{
      \"type\": \"password\",
      \"value\": \"$TEST_PASS\",
      \"temporary\": false
    }]
  }" || echo "   (user may already exist)"
echo "✅ Test user ready"

echo ""
echo "=========================================="
echo "  Keycloak Setup Complete!"
echo "=========================================="
echo ""
echo "  Keycloak Admin:  $KEYCLOAK_URL (admin/admin)"
echo "  Realm:           $REALM"
echo "  Client ID:       $CLIENT_ID"
echo "  Client Secret:   $CLIENT_SECRET"
echo "  Test User:       $TEST_USER / $TEST_PASS"
echo ""
echo "  JWKS URL:        $KEYCLOAK_URL/realms/$REALM/protocol/openid-connect/certs"
echo "  Token Endpoint:  $KEYCLOAK_URL/realms/$REALM/protocol/openid-connect/token"
echo ""
echo "  Quick test (get a token):"
echo "  curl -X POST $KEYCLOAK_URL/realms/$REALM/protocol/openid-connect/token \\"
echo "    -d 'grant_type=password' \\"
echo "    -d 'client_id=$CLIENT_ID' \\"
echo "    -d 'client_secret=$CLIENT_SECRET' \\"
echo "    -d 'username=$TEST_USER' \\"
echo "    -d 'password=$TEST_PASS'"
echo ""
