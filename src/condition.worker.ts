import { passingCondition } from "./passing-condition";

self.onmessage = ({
  data,
}: MessageEvent<Parameters<typeof passingCondition>>) => {
  const suggestion = passingCondition(...data);
  const [space, failed, selected, source, mode, feedback] = data;
  self.postMessage(
    !suggestion && feedback
      ? passingCondition(space, failed, selected, source, mode)
      : suggestion,
  );
};
