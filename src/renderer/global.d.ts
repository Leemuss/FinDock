import { FinDockApi } from '../shared/types';

declare global {
  interface Window {
    finDockApi: FinDockApi;
  }
}

export {};
