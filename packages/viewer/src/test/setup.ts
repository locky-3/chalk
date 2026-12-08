import { configure } from "@testing-library/react";

// Lazy panels and engines load slower on shared CI runners than locally.
configure({ asyncUtilTimeout: 5000 });
