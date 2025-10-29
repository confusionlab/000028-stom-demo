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
  
  // Check if we're in a server environment
  if (typeof window === 'undefined') {
    try {
      const fs = require('fs');
      const path = require('path');
      
      const apiPath = path.join(process.cwd(), 'convex', '_generated', 'api.js');
      
      // Only require if files actually exist
      if (fs.existsSync(apiPath)) {
        try {
          // @ts-expect-error - Dynamic require, module may not exist in some environments
          const api = require('../convex/_generated/api');
          // @ts-expect-error - Dynamic require, module may not exist in some environments  
          const dataModel = require('../convex/_generated/dataModel');
          
          if (api?.api && dataModel?.Id) {
            convexModules = {
              api: api.api,
              Id: dataModel.Id,
            };
          }
        } catch (requireError) {
          // Module exists but may have other issues, silently continue
          console.warn('Could not load Convex modules:', requireError);
        }
      }
    } catch (e) {
      // File system check failed, silently continue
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

