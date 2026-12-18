// Keeps the Kapy conversation on this phone, one per account. The pure part
// (what is stored and how it is checked on the way back) is in ./kapy-history.

import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ChatMessage } from "./kapy-chat";
import { chatKey, parseStoredChat, serializeChat, type StoredChat } from "./kapy-history";

/** The saved conversation, or null. Never throws: a chat that cannot be read is simply a new chat. */
export async function loadKapyChat(userId: string): Promise<StoredChat | null> {
  try {
    return parseStoredChat(await AsyncStorage.getItem(chatKey(userId)));
  } catch {
    return null;
  }
}

/** Saves the conversation, or removes it when only the greeting is left. Best effort. */
export async function saveKapyChat(
  userId: string,
  messages: ChatMessage[],
  context: Record<string, unknown> | null
): Promise<void> {
  try {
    const text = serializeChat(messages, context);
    if (text === null) await AsyncStorage.removeItem(chatKey(userId));
    else await AsyncStorage.setItem(chatKey(userId), text);
  } catch {
    // Storage full or unavailable: the chat still works, it just will not be remembered.
  }
}

export async function clearKapyChat(userId: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(chatKey(userId));
  } catch {
    // Nothing to do: the next launch reads whatever is there and checks it.
  }
}
