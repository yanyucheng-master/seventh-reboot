import type { Locale } from '../i18n';
import { fillObserverName } from './recall';

export type EpilogueKind = 'normal' | 'true';

export type EpilogueNode = {
  id: string;
  content: string;
  delay: number;
  nextId: string;
};

const EPILOGUE_NODES: EpilogueNode[] = [
  {
    "id": "EPI-N-0001",
    "content": "后记 / Epilogue",
    "delay": 2000,
    "nextId": "EPI-N-0002"
  },
  {
    "id": "EPI-N-0002",
    "content": "12 年后 · 后记\n深空航行学院",
    "delay": 3000,
    "nextId": "EPI-N-0003"
  },
  {
    "id": "EPI-N-0003",
    "content": "学生：“老师，你为什么总看星星？”",
    "delay": 2600,
    "nextId": "EPI-N-0004"
  },
  {
    "id": "EPI-N-0004",
    "content": "Nova：“不知道，可能只是习惯。”",
    "delay": 3200,
    "nextId": "EPI-N-0005"
  },
  {
    "id": "EPI-N-0005",
    "content": "学生：“你在等什么人吗？”",
    "delay": 2600,
    "nextId": "EPI-N-0006"
  },
  {
    "id": "EPI-N-0006",
    "content": "Nova 沉默了一会",
    "delay": 2400,
    "nextId": "EPI-N-0007"
  },
  {
    "id": "EPI-N-0007",
    "content": "“也许吧。”",
    "delay": 2600,
    "nextId": "EPI-N-0008"
  },
  {
    "id": "EPI-N-0008",
    "content": "她从口袋里拿出一颗牛奶糖\n糖纸已经泛黄",
    "delay": 3200,
    "nextId": "EPI-N-0009"
  },
  {
    "id": "EPI-N-0009",
    "content": "她不记得为什么一直舍不得吃\n也想不起自己曾经想把它留给谁",
    "delay": 3200,
    "nextId": "EPI-N-0010"
  },
  {
    "id": "EPI-N-0010",
    "content": "只是每次摸到它\n她都会想起几个很长的夜班\n通讯那头好像一直有人\n等她把话说完",
    "delay": 3800,
    "nextId": "EPI-N-0011"
  },
  {
    "id": "EPI-N-0011",
    "content": "她想不起那个人的名字\n也想不起对方说过什么",
    "delay": 3200,
    "nextId": "EPI-N-0012"
  },
  {
    "id": "EPI-N-0012",
    "content": "她把糖放回口袋\n还是没舍得吃\n普通结局：《循环之外》",
    "delay": 3200,
    "nextId": "MENU"
  },
  {
    "id": "EPI-T-0001",
    "content": "后记 / Epilogue",
    "delay": 2200,
    "nextId": "EPI-T-0002"
  },
  {
    "id": "EPI-T-0002",
    "content": "12 年后 · 后记\n深空航行学院",
    "delay": 3000,
    "nextId": "EPI-T-0003"
  },
  {
    "id": "EPI-T-0003",
    "content": "学生：“老师，为什么观测室总有一个空座位？”",
    "delay": 3200,
    "nextId": "EPI-T-0004"
  },
  {
    "id": "EPI-T-0004",
    "content": "Nova 站在窗前\n这一次，她没有沉默太久",
    "delay": 3200,
    "nextId": "EPI-T-0005"
  },
  {
    "id": "EPI-T-0005",
    "content": "“留给一个从来没坐过这里的人。”",
    "delay": 3800,
    "nextId": "EPI-T-0006"
  },
  {
    "id": "EPI-T-0006",
    "content": "学生：“那个人叫什么名字？”",
    "delay": 3200,
    "nextId": "EPI-T-0007"
  },
  {
    "id": "EPI-T-0007",
    "content": "Nova 笑了一下",
    "delay": 2600,
    "nextId": "EPI-T-0008"
  },
  {
    "id": "EPI-T-0008",
    "content": "“我不知道对方真正的名字。”",
    "delay": 3200,
    "nextId": "EPI-T-0009"
  },
  {
    "id": "EPI-T-0009",
    "content": "“系统叫对方 Observer-01。”\n“我后来也一直这么叫。”",
    "delay": 3600,
    "nextId": "EPI-T-0010"
  },
  {
    "id": "EPI-T-0010",
    "content": "学生走后\nNova 从口袋里拿出一颗牛奶糖\n是当年那颗没送出去的",
    "delay": 3600,
    "nextId": "EPI-T-0011"
  },
  {
    "id": "EPI-T-0011",
    "content": "她记得这颗糖\n也记得那朵小白花\n记得 N7\n记得观测室",
    "delay": 2600,
    "nextId": "EPI-T-0012"
  },
  {
    "id": "EPI-T-0012",
    "content": "她还记得最开始的那句话",
    "delay": 3000,
    "nextId": "EPI-T-0013"
  },
  {
    "id": "EPI-T-0013",
    "content": "真的有人收到了\n真的有人回答过她",
    "delay": 3600,
    "nextId": "MENU"
  }
];

export const EPILOGUE_START_IDS: Record<EpilogueKind, string> = {
  normal: 'EPI-N-0001',
  true: 'EPI-T-0001',
};

export const EPILOGUE_NODE_MAP = new Map(EPILOGUE_NODES.map(node => [node.id, node]));

export function getEpilogueNodes(kind: EpilogueKind): EpilogueNode[] {
  const prefix = kind === 'normal' ? 'EPI-N-' : 'EPI-T-';
  return EPILOGUE_NODES.filter(node => node.id.startsWith(prefix));
}

/** In the true ending Nova may have been told a name; the epilogue then uses it. */
const EPILOGUE_TEXT_WHEN_NAMED: Record<Locale, Record<string, string>> = {
  'zh-CN': {
    'EPI-T-0008': '“{observerName}。”',
    'EPI-T-0009': '“系统只认得 Observer-01。”\n“名字是最后一刻才告诉我的。”',
  },
  'en-US': {
    'EPI-T-0008': '“{observerName}.”',
    'EPI-T-0009': '“The system only knew them as Observer-01.”\n“They told me their name at the very end.”',
  },
};

export function getLocalizedEpilogueNodes(
  kind: EpilogueKind,
  locale: Locale,
  observerName = '',
): EpilogueNode[] {
  const localized = locale === 'en-US' ? EPILOGUE_TEXT_EN : EPILOGUE_TEXT_ZH;
  const named = observerName ? EPILOGUE_TEXT_WHEN_NAMED[locale] : undefined;
  return getEpilogueNodes(kind).map(node => ({
    ...node,
    content: fillObserverName(named?.[node.id] ?? localized[node.id] ?? node.content, observerName),
  }));
}

const EPILOGUE_TEXT_ZH: Record<string, string> = {
  "EPI-N-0001": "后记 / Epilogue",
  "EPI-N-0002": "12 年后 · 后记\n深空航行学院",
  "EPI-N-0003": "学生：“老师，你为什么总看星星？”",
  "EPI-N-0004": "Nova：“不知道，可能只是习惯。”",
  "EPI-N-0005": "学生：“你在等什么人吗？”",
  "EPI-N-0006": "Nova 沉默了一会",
  "EPI-N-0007": "“也许吧。”",
  "EPI-N-0008": "她从口袋里拿出一颗牛奶糖\n糖纸已经泛黄",
  "EPI-N-0009": "她不记得为什么一直舍不得吃\n也想不起自己曾经想把它留给谁",
  "EPI-N-0010": "只是每次摸到它\n她都会想起几个很长的夜班\n通讯那头好像一直有人\n等她把话说完",
  "EPI-N-0011": "她想不起那个人的名字\n也想不起对方说过什么",
  "EPI-N-0012": "她把糖放回口袋\n还是没舍得吃\n普通结局：《循环之外》",
  "EPI-T-0001": "后记 / Epilogue",
  "EPI-T-0002": "12 年后 · 后记\n深空航行学院",
  "EPI-T-0003": "学生：“老师，为什么观测室总有一个空座位？”",
  "EPI-T-0004": "Nova 站在窗前\n这一次，她没有沉默太久",
  "EPI-T-0005": "“留给一个从来没坐过这里的人。”",
  "EPI-T-0006": "学生：“那个人叫什么名字？”",
  "EPI-T-0007": "Nova 笑了一下",
  "EPI-T-0008": "“我不知道对方真正的名字。”",
  "EPI-T-0009": "“系统叫对方 Observer-01。”\n“我后来也一直这么叫。”",
  "EPI-T-0010": "学生走后\nNova 从口袋里拿出一颗牛奶糖\n是当年那颗没送出去的",
  "EPI-T-0011": "她记得这颗糖\n也记得那朵小白花\n记得 N7\n记得观测室",
  "EPI-T-0012": "她还记得最开始的那句话",
  "EPI-T-0013": "真的有人收到了\n真的有人回答过她"
};
const EPILOGUE_TEXT_EN: Record<string, string> = {
  "EPI-N-0001": "Epilogue",
  "EPI-N-0002": "Twelve Years Later\nDeep-Space Navigation Academy",
  "EPI-N-0003": "Student: “Professor, why are you always looking at the stars?”",
  "EPI-N-0004": "Nova: “I don't know. Maybe it is just a habit.”",
  "EPI-N-0005": "Student: “Are you waiting for someone?”",
  "EPI-N-0006": "Nova was silent for a moment.",
  "EPI-N-0007": "“Maybe.”",
  "EPI-N-0008": "She took a piece of milk candy from her pocket.\nThe wrapper had yellowed with age.",
  "EPI-N-0009": "She did not remember why she could never bring herself to eat it,\nor whom she had once wanted to save it for.",
  "EPI-N-0010": "But whenever she touched it,\nshe thought of a few long night shifts,\nand someone on the other end of the channel\nwaiting for her to finish what she was saying.",
  "EPI-N-0011": "She could not recall that person's name,\nor anything they had said.",
  "EPI-N-0012": "She put the candy back in her pocket\nand still did not eat it.\nNormal Ending: Beyond the Cycle",
  "EPI-T-0001": "Epilogue",
  "EPI-T-0002": "Twelve Years Later\nDeep-Space Navigation Academy",
  "EPI-T-0003": "Student: “Professor, why is there always an empty seat in the observatory?”",
  "EPI-T-0004": "Nova stood by the window.\nThis time, she did not stay silent for long.",
  "EPI-T-0005": "“I keep it for someone who never got to sit here.”",
  "EPI-T-0006": "Student: “What was their name?”",
  "EPI-T-0007": "Nova smiled.",
  "EPI-T-0008": "“I never knew their real name.”",
  "EPI-T-0009": "“The system called them Observer-01.”\n“I kept calling them that afterward.”",
  "EPI-T-0010": "After the student left,\nNova took a piece of milk candy from her pocket,\nthe one she never got to give away.",
  "EPI-T-0011": "She remembered the candy.\nShe remembered the little white flower,\nN7,\nand the observatory.",
  "EPI-T-0012": "She also remembered the very first line.",
  "EPI-T-0013": "Someone really had received it.\nSomeone really had answered her."
};
