import axios from "axios";
import { HttpsProxyAgent } from "https-proxy-agent";

export async function scrapeGithub(username) {
    const options = {
        url: `https://api.github.com/users/${username}/repos`,
        headers: {
            "User-Agent": "AI-Interviewer-MERN-App"
        }
    };

    if (process.env.PROXY_URL) {
        options.httpsAgent = new HttpsProxyAgent(process.env.PROXY_URL);
    }

    try {
        const userRepos = await axios.request(options);
        return userRepos.data.map((x) => ({
            description: x.description || "",
            name: x.name,
            fullName: x.full_name,
            starCount: x.stargazers_count || 0
        }));
    } catch (error) {
        console.error("Error scraping GitHub repos for user:", username, error.message);
        // Return empty array instead of crashing so the user can still proceed
        return [];
    }
}
