import { createContext, useContext } from "react";
import { NullReporter, type EventReporter } from "./events";

const fallback = new NullReporter();
export const ReporterContext = createContext<EventReporter>(fallback);
export const useReporter = (): EventReporter => useContext(ReporterContext);
