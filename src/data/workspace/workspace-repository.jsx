import workspace from "../content/workspace.json";
import workspaceList from "../content/workspace-list.json";

export const getWorkspaceContent = async () => {
  return workspace;
};

export const getWorkspaceList = async () => {
  return workspaceList;
};
