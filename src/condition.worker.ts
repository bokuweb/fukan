import { passingCondition } from "./passing-condition";

self.onmessage = ({
  data,
}: MessageEvent<Parameters<typeof passingCondition>>) => {
  self.postMessage(passingCondition(...data));
};
