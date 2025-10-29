/**
 * Lazy-loaded Convex client wrapper
 * Handles the case where Convex generated files may not exist yet
 * 
 * Note: Convex files are generated after running `pnpm convex dev`
 */

let convexModules: {
  api?: any;
  Id?: any;
} = {};

let initialized = false;

export function initConvexModules() {
  if (initialized) return convexModules;
  
  // Check if we're in a server environment and Convex URL is set
  if (typeof window === 'undefined' && process.env.NEXT_PUBLIC_CONVEX_URL) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const api = require('../convex/_generated/api');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const dataModel = require('../convex/_generated/dataModel');
      
      if (api?.api && dataModel?.Id) {
        convexModules = {
          api: api.api,
          Id: dataModel.Id,
        };
        console.log('Convex modules loaded successfully');
      } else {
        console.warn('Convex modules loaded but missing api or Id');
      }
    } catch (requireError) {
      console.warn('Could not load Convex modules:', requireError);
    }
  }
  
  initialized = true;
  return convexModules;
}

export function isConvexAvailable(): boolean {
  const modules = initConvexModules();
  return !!(modules.api && modules.Id);
}

export function getConvexApi() {
  return initConvexModules().api;
}

