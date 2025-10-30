import { FlowHistoryEntry, FlowMap } from '../types/schemas';
import { RenderItem, buildRenderModel } from './playerRenderModel';

export type PlayerEvent =
  | { type: 'historyAppend'; entry: FlowHistoryEntry }
  | { type: 'historyUpdate'; entry: FlowHistoryEntry }
  | { type: 'userSubmit'; entryId: string; payload: unknown }
  | { type: 'engineWait'; waitingOn?: string[] }
  | { type: 'engineResume' };

export type PlayerState = {
  items: RenderItem[];
  waitingOn?: string[];
};

export function reducePlayer(
  state: PlayerState,
  event: PlayerEvent,
  flowHistory: FlowHistoryEntry[],
  flowMap: FlowMap
): PlayerState {
  switch (event.type) {
    case 'historyAppend':
    case 'historyUpdate': {
      return { ...state, items: buildRenderModel(flowHistory, flowMap) };
    }
    case 'engineWait': {
      return { ...state, waitingOn: event.waitingOn };
    }
    case 'engineResume': {
      return { ...state, waitingOn: undefined };
    }
    case 'userSubmit': {
      // No state change here; actual history update will come from engine
      return state;
    }
  }
}


