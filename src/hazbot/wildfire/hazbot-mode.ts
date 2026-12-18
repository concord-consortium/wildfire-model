import { getUrlConfig } from "../../config";

// Chat mode asks the tutor in place of the rules feedback; any value other than "chat" keeps the rules.
export const hazbotChatMode = () => getUrlConfig().hazbotMode === "chat";
