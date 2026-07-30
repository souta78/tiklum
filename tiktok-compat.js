const { WebcastPushConnection: LegacyWebcastPushConnection } = require('tiktok-live-connector/legacy');

function sanitizeLegacyMessage(message) {
  if (!message || !message.decodedData || !message.decodedData.data) {
    return message;
  }

  const data = message.decodedData.data;
  if (message.method === 'WebcastRoomUserSeqMessage' && !Array.isArray(data.ranksList)) {
    data.ranksList = [];
  }

  if (message.method === 'WebcastChatMessage' && !Array.isArray(data.emotes)) {
    data.emotes = [];
  }

  if (message.method === 'WebcastEmoteChatMessage' && !Array.isArray(data.emoteList)) {
    data.emoteList = [];
  }

  return message;
}

function patchLegacyWebcastConnection() {
  const proto = LegacyWebcastPushConnection && LegacyWebcastPushConnection.prototype;
  if (!proto || proto.__tiktokCompatPatched) return;

  const original = proto.processProtoMessageFetchResult;
  proto.processProtoMessageFetchResult = function processProtoMessageFetchResult(fetchResult) {
    if (!fetchResult || !Array.isArray(fetchResult.messages)) {
      return original.call(this, fetchResult);
    }

    fetchResult.messages = fetchResult.messages.map((message) => sanitizeLegacyMessage(message));
    return original.call(this, fetchResult);
  };

  proto.__tiktokCompatPatched = true;
}

module.exports = {
  sanitizeLegacyMessage,
  patchLegacyWebcastConnection,
};
