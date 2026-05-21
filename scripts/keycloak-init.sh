#!/bin/sh
#
# Keycloak auto-provisioning script.
# Runs as an init container to create the MCP realm, client, and test user.
#

set -e

KEYCLOAK_URL="${KEYCLOAK_URL:-http://keycloak:8080}"
ADMIN_USER="${KC_ADMIN_USER:-admin}"
ADMIN_PASS="${KC_ADMIN_PASS:-admin}"
REALM="${KC_REALM:-mcp}"
CLIENT_ID="${KC_CLIENT_ID:-mcp-client}"
CLIENT_SECRET="${KC_CLIENT_SECRET:-mcp-client-secret}"
TEST_USER="${KC_TEST_USER:-mcpuser}"
TEST_PASS="${KC_TEST_PASS:-mcppass}"

echo "⏳ Waiting for Keycloak to be ready..."
until curl -sf "$KEYCLOAK_URL/realms/master" > /dev/null 2>&1; do
  sleep 3
done
echo "✅ Keycloak is ready"

# Get admin token
echo "🔐 Getting admin token..."
ADMIN_TOKEN=$(curl -sf -X POST "$KEYCLOAK_URL/realms/master/protocol/openid-connect/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "username=$ADMIN_USER" \
  -d "password=$ADMIN_PASS" \
  -d "grant_type=password" \
  -d "client_id=admin-cli" | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p')

if [ -z "$ADMIN_TOKEN" ]; then
  echo "❌ Failed to get admin token"
  exit 1
fi
echo "✅ Got admin token"

# Create realm
echo "🏰 Creating realm '$REALM'..."
REALM_RESPONSE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$KEYCLOAK_URL/admin/realms" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{
    \"realm\": \"$REALM\",
    \"enabled\": true,
    \"registrationAllowed\": true
  }")

if [ "$REALM_RESPONSE" = "201" ]; then
  echo "✅ Realm created"
elif [ "$REALM_RESPONSE" = "409" ]; then
  echo "✅ Realm already exists"
else
  echo "⚠️  Realm creation returned HTTP $REALM_RESPONSE"
fi

# Create client
echo "🖥️  Creating client '$CLIENT_ID'..."
CLIENT_RESPONSE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$KEYCLOAK_URL/admin/realms/$REALM/clients" \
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
    \"redirectUris\": [\"http://localhost:*\", \"http://127.0.0.1:*\"],
    \"webOrigins\": [\"*\"],
    \"attributes\": {
      \"pkce.code.challenge.method\": \"S256\"
    }
  }")

if [ "$CLIENT_RESPONSE" = "201" ]; then
  echo "✅ Client created"
elif [ "$CLIENT_RESPONSE" = "409" ]; then
  echo "✅ Client already exists"
else
  echo "⚠️  Client creation returned HTTP $CLIENT_RESPONSE"
fi

# Configure client registration policies — allow localhost as trusted host
echo "🔒 Configuring client registration trusted hosts..."

# Get the existing client-registration policies (initial-access component)
# We need to update the "Trusted Hosts" policy to include localhost
COMPONENTS=$(curl -s "$KEYCLOAK_URL/admin/realms/$REALM/components?type=org.keycloak.services.clientregistration.policy.ClientRegistrationPolicy" \
  -H "Authorization: Bearer $ADMIN_TOKEN")

# Find the trusted-hosts component and update it
TRUSTED_HOST_ID=$(echo "$COMPONENTS" | sed -n 's/.*"id":"\([^"]*\)"[^}]*"providerId":"trusted-hosts".*/\1/p' | head -1)

if [ -n "$TRUSTED_HOST_ID" ]; then
  curl -s -o /dev/null -X PUT "$KEYCLOAK_URL/admin/realms/$REALM/components/$TRUSTED_HOST_ID" \
    -H "Authorization: Bearer $ADMIN_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{
      \"id\": \"$TRUSTED_HOST_ID\",
      \"name\": \"Trusted Hosts\",
      \"providerId\": \"trusted-hosts\",
      \"providerType\": \"org.keycloak.services.clientregistration.policy.ClientRegistrationPolicy\",
      \"parentId\": \"$REALM\",
      \"config\": {
        \"host-sending-registration-request-must-match\": [\"false\"],
        \"trusted-hosts\": [\"localhost\", \"127.0.0.1\"]
      }
    }"
  echo "✅ Trusted hosts configured (localhost, 127.0.0.1)"
else
  echo "⚠️  Could not find trusted-hosts policy — disabling host check on all policies"
  # Fallback: extract all IDs near trusted-hosts and update them
  for COMP_ID in $(echo "$COMPONENTS" | grep -o '"id":"[^"]*"' | grep -o '[^"]*' | grep -v 'id'); do
    curl -s -o /dev/null -X PUT "$KEYCLOAK_URL/admin/realms/$REALM/components/$COMP_ID" \
      -H "Authorization: Bearer $ADMIN_TOKEN" \
      -H "Content-Type: application/json" \
      -d "{
        \"id\": \"$COMP_ID\",
        \"name\": \"Trusted Hosts\",
        \"providerId\": \"trusted-hosts\",
        \"providerType\": \"org.keycloak.services.clientregistration.policy.ClientRegistrationPolicy\",
        \"parentId\": \"$REALM\",
        \"config\": {
          \"host-sending-registration-request-must-match\": [\"false\"],
          \"trusted-hosts\": [\"localhost\", \"127.0.0.1\"]
        }
      }" 2>/dev/null
  done
  echo "✅ Trusted hosts updated"
fi

# Create test user
echo "👤 Creating test user '$TEST_USER'..."
USER_RESPONSE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$KEYCLOAK_URL/admin/realms/$REALM/users" \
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
  }")

if [ "$USER_RESPONSE" = "201" ]; then
  echo "✅ Test user created"
elif [ "$USER_RESPONSE" = "409" ]; then
  echo "✅ Test user already exists"
else
  echo "⚠️  User creation returned HTTP $USER_RESPONSE"
fi

# Verify realm exists
echo ""
echo "🔍 Verifying realm..."
VERIFY=$(curl -s -o /dev/null -w "%{http_code}" "$KEYCLOAK_URL/realms/$REALM/.well-known/openid-configuration")
if [ "$VERIFY" = "200" ]; then
  echo "✅ Realm '$REALM' is accessible"
else
  echo "❌ Realm verification failed (HTTP $VERIFY)"
  exit 1
fi

echo ""
echo "=========================================="
echo "  Keycloak Setup Complete!"
echo "=========================================="
echo "  Realm: $REALM | Client: $CLIENT_ID | User: $TEST_USER/$TEST_PASS"
echo "  JWKS: $KEYCLOAK_URL/realms/$REALM/protocol/openid-connect/certs"
echo "=========================================="
