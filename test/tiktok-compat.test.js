const test = require('node:test');
const assert = require('node:assert/strict');

const { sanitizeLegacyMessage, patchLegacyWebcastConnection } = require('../tiktok-compat');

test('sanitizeLegacyMessage fills missing ranksList for room messages', () => {
  const message = {
    method: 'WebcastRoomUserSeqMessage',
    decodedData: {
      data: {},
    },
  };

  const sanitized = sanitizeLegacyMessage(message);

  assert.deepEqual(sanitized.decodedData.data.ranksList, []);
});

test('patchLegacyWebcastConnection wraps the legacy handler safely', async () => {
  const { WebcastPushConnection } = require('tiktok-live-connector/legacy');

  patchLegacyWebcastConnection();

  const instance = {
    emit() {},
    disconnect() {},
  };

  await assert.doesNotReject(() =>
    WebcastPushConnection.prototype.processProtoMessageFetchResult.call(instance, {
      messages: [
        {
          method: 'WebcastRoomUserSeqMessage',
          decodedData: {
            data: {},
          },
        },
      ],
    })
  );
});
