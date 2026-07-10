import project from "../content/project.json";
import projectList from "../content/project-list.json";

export const getProjectContent = async () => {
  return project;
};

export const getProjectList = async () => {
  return projectList;
};
