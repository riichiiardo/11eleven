/**
 * Curated pool of real football manager photos used as profile pictures.
 *
 * Source: Wikimedia Commons (openly licensed, CC BY / CC BY-SA / public
 * domain). Images are served through Commons' stable Special:FilePath
 * endpoint, which redirects to a 480px thumbnail of the original file. Every
 * entry links back to its file page for attribution, and the UI falls back to
 * the user's initials when a photo cannot be loaded.
 *
 * EA SPORTS FC does not publish a public manager-avatar API, so this pool
 * combines the best openly available portraits of real dugout legends.
 */

export type CoachAvatar = {
  id: string;
  /** Manager shown in the gallery. */
  name: string;
  /** Thumbnail URL (Commons Special:FilePath, width-limited). */
  photo: string;
  /** Attribution page of the original file. */
  page: string;
  author: string;
  license: string;
  licenseUrl: string | null;
};

function commons(file: string): Pick<CoachAvatar, "photo" | "page"> {
  return {
    photo: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=480`,
    page: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}`,
  };
}

function avatar(id: string, name: string, file: string, author: string, license: string, licenseUrl: string | null): CoachAvatar {
  return { id, name, ...commons(file), author, license, licenseUrl };
}

export const COACH_AVATARS: CoachAvatar[] = [
  avatar("guardiola", "Pep Guardiola", "Pep Guardiola 9498.jpg", "Harald Bischoff", "CC BY-SA 3.0", "https://creativecommons.org/licenses/by-sa/3.0"),
  avatar("ancelotti", "Carlo Ancelotti", "Carlo Ancelotti pelo Bayern.jpg", "史莱克", "CC BY-SA 2.0", "https://creativecommons.org/licenses/by-sa/2.0"),
  avatar("mourinho", "José Mourinho", "Fenerbahce manager Jose Mourinho and Ali Koç, June 2024 (cropped).jpg", "Hilmi Hacaloğlu", "Public domain", null),
  avatar("klopp", "Jürgen Klopp", "Jürgen Klopp (14695960278).jpg", "Tim Reckmann from Hamm, Deutschland", "CC BY 2.0", "https://creativecommons.org/licenses/by/2.0"),
  avatar("simeone", "Diego Simeone", "Diego Simeone - 01.jpg", "Carlos Delgado", "CC BY-SA 3.0", "https://creativecommons.org/licenses/by-sa/3.0"),
  avatar("arteta", "Mikel Arteta", "Mikel Arteta Arsenal Borussia Dortmund.jpg", "wonker", "CC BY 2.0", "https://creativecommons.org/licenses/by/2.0"),
  avatar("slot", "Arne Slot", "Arne Slot 04012026 (2).jpg", "Timmy96", "CC0", "https://creativecommons.org/publicdomain/zero/1.0/deed.en"),
  avatar("xabi", "Xabi Alonso", "Xabi Alonso Real Sociedad B (cropped).jpg", "Giovanni Batista Rodriguez", "CC BY-SA 2.0", "https://creativecommons.org/licenses/by-sa/2.0"),
  avatar("zidane", "Zinedine Zidane", "Zinedine Zidane 2008.jpg", "Raphaël Labbé", "CC BY-SA 2.0", "https://creativecommons.org/licenses/by-sa/2.0"),
  avatar("conte", "Antonio Conte", "Antonio Conte December 2016.jpg", "Brian Minkoff-London Pixels", "CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0"),
  avatar("bielsa", "Marcelo Bielsa", "Marcelo Bielsa OM 2015 Cropped.jpg", "Mathieu from Marseille, France", "CC BY-SA 2.0", "https://creativecommons.org/licenses/by-sa/2.0"),
  avatar("flick", "Hansi Flick", "Hans-Dieter Flick during a press conference in April 2025 at FC Barcelona.jpg", "JaflaumS05", "CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0"),
  avatar("wiegman", "Sarina Wiegman", "Sarina Wiegman ENG vs CZE (cropped).jpg", "James Boyes from UK", "CC BY 2.0", "https://creativecommons.org/licenses/by/2.0"),
];
