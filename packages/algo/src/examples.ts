import { AlgorithmVisual } from "@chalk/schema";
import bfs from "./examples/bfs.json" with { type: "json" };
import binarySearch from "./examples/binary-search.json" with { type: "json" };
import bubbleSort from "./examples/bubble-sort.json" with { type: "json" };
import fibonacci from "./examples/fibonacci.json" with { type: "json" };
import quicksort from "./examples/quicksort.json" with { type: "json" };
import twoPointers from "./examples/two-pointers.json" with { type: "json" };

export const algorithmExamples: Record<string, AlgorithmVisual> = {
  bfs: AlgorithmVisual.parse(bfs),
  "binary-search": AlgorithmVisual.parse(binarySearch),
  "bubble-sort": AlgorithmVisual.parse(bubbleSort),
  fibonacci: AlgorithmVisual.parse(fibonacci),
  quicksort: AlgorithmVisual.parse(quicksort),
  "two-pointers": AlgorithmVisual.parse(twoPointers),
};
