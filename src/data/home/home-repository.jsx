import readme from "../content/readme.json";
import experience from "../content/experience.json";

export const getProfilePhoto = async () => {
  return readme.map(({ avatar_url }) => ({ avatar_url }));
};

export const getReadMeContent = async () => {
  return readme;
};

export const getExperienceContent = async () => {
  return experience;
};
