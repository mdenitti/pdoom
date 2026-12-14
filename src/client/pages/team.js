import { withBase, fullUrl } from "../base-path.js";
import { TEAM_MEMBERS, SYNTRAPXL_COURSE_URL, getTeamMemberBySlug, getAdjacentMembers } from "../data/team.js";
import { escapeHtml, showToast } from "../components/layout.js";
import { copyTextToClipboard } from "../components/share-studio.js";

function linkedInGlyph() {
  return `<span class="bio-in-badge" aria-hidden="true">in</span>`;
}

/**
 * Render the cohort overview page (/team) listing all 13 SyntraPXL students and docent.
 */
export function renderTeamPage(mainEl) {
  let query = "";

  const students = TEAM_MEMBERS.filter((m) => m.role !== "Docent");
  const docent = TEAM_MEMBERS.find((m) => m.role === "Docent");

  mainEl.innerHTML = `
    <div class="section-block" style="margin-top:20px;">
      <section class="faq-hero">
        <span class="credit-pill">SYNTRA PXL · DAGOPLEIDING FULL STACK &amp; AI AUTOMATION DEVELOPER</span>
        <h1 class="hero-headline" style="margin-top:14px;">Cursisten &amp; Team achter p-doom.be</h1>
        <p style="color:var(--color-tertiary); max-width:760px; margin:10px 0 0; font-size:15.5px;">
          Maak kennis met de 13 cursisten en hun docent van SyntraPXL die samen deze openbare AI-risico-index,
          live nieuws-pipeline, stemmachine en 3D Motorkap uitwerkten. Klik op een profiel voor de volledige bio
          of open rechtstreeks het LinkedIn-profiel.
        </p>

        <div class="faq-filter-bar">
          <input id="teamSearchInput" class="input-pill" type="search" placeholder="Zoek op naam, skill of thema (bv. Jeroen, Bayes, Three.js, SQL)..." aria-label="Zoek in cursisten en team" />
          <a class="btn-white-ghost" href="${SYNTRAPXL_COURSE_URL}" target="_blank" rel="noopener noreferrer">Opleiding SyntraPXL &#8599;</a>
        </div>
      </section>

      <section class="section-block">
        <div class="section-head">
          <div>
            <div class="section-eyebrow">13 Cursisten · Cohort 2026</div>
            <h2 class="section-h2">Cursisten (<span id="teamCountBadge">${students.length}</span>)</h2>
          </div>
          <a class="btn-pill-outline" href="${withBase("/")}" data-link>&larr; Terug naar overzicht</a>
        </div>
        <div id="teamGridMount" class="team-grid"></div>
      </section>

      ${docent ? `
        <section class="section-block">
          <div class="section-eyebrow">Begeleiding</div>
          <h2 class="section-h2" style="margin-bottom:14px;">Docent</h2>
          <div class="white-card" style="display:flex; justify-content:space-between; align-items:center; gap:20px; flex-wrap:wrap;">
            <div style="display:flex; align-items:center; gap:16px; flex:1; min-width:0;">
              <div class="bio-avatar" style="background:${escapeHtml(docent.accent)}; width:64px; height:64px; font-size:24px;">${escapeHtml(docent.initials)}</div>
              <div>
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                  <strong style="font-size:20px;">${escapeHtml(docent.name)}</strong>
                  <span class="tag" style="background:var(--color-accent-1); color:#FFFFFF;">Docent</span>
                </div>
                <div style="font-size:13.5px; color:var(--color-basic-5); margin-top:4px;">${escapeHtml(docent.focus)}</div>
              </div>
            </div>
            <div style="display:flex; gap:10px; flex-wrap:wrap;">
              <a class="btn-pill-dark" href="${withBase("/team/" + encodeURIComponent(docent.slug))}" data-link>Bekijk bio</a>
              <a class="btn-pill-outline" href="${escapeHtml(docent.linkedinUrl)}" target="_blank" rel="noopener noreferrer">${linkedInGlyph()} LinkedIn</a>
              <a class="btn-pill-outline" href="${SYNTRAPXL_COURSE_URL}" target="_blank" rel="noopener noreferrer">Opleiding &#8599;</a>
            </div>
          </div>
        </section>
      ` : ""}
    </div>
  `;

  function renderGrid() {
    const q = query.trim().toLowerCase();
    const filtered = students.filter((m) => {
      if (!q) return true;
      const hay = [m.name, m.focus, m.bio, ...m.skills, ...m.contributions].join(" ").toLowerCase();
      return hay.includes(q);
    });

    const countEl = document.getElementById("teamCountBadge");
    if (countEl) countEl.textContent = String(filtered.length);

    const mount = document.getElementById("teamGridMount");
    if (!mount) return;
    if (filtered.length === 0) {
      mount.innerHTML = `<div class="gray-card" style="color:var(--color-basic-5);">Geen cursisten gevonden voor "${escapeHtml(query)}".</div>`;
      return;
    }

    mount.innerHTML = filtered
      .map((m) => `
        <article class="team-card">
          <div class="team-card-head">
            <div class="bio-avatar" style="background:${escapeHtml(m.accent)};">${escapeHtml(m.initials)}</div>
            <div style="min-width:0; flex:1;">
              <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                <h3 class="display" style="font-size:24px; margin:0; line-height:1.05;">
                  <a href="${withBase("/team/" + encodeURIComponent(m.slug))}" data-link style="color:inherit; text-decoration:none;">${escapeHtml(m.name)}</a>
                </h3>
                <a class="team-card-in" href="${escapeHtml(m.linkedinUrl)}" target="_blank" rel="noopener noreferrer" title="LinkedIn van ${escapeHtml(m.name)}" aria-label="LinkedIn van ${escapeHtml(m.name)}">in</a>
              </div>
              <div style="font-size:12.5px; font-weight:700; color:var(--color-basic-5); margin-top:4px;">${escapeHtml(m.focus)}</div>
            </div>
          </div>

          <p style="font-size:13.8px; color:var(--color-basic-5); line-height:1.55; margin:0;">
            ${escapeHtml(m.bio)}
          </p>

          <div class="tag-row">
            ${m.skills.slice(0, 4).map((s) => `<span class="tag muted">${escapeHtml(s)}</span>`).join("")}
          </div>

          <div class="team-card-actions">
            <a class="btn-pill-dark" href="${withBase("/team/" + encodeURIComponent(m.slug))}" data-link style="padding:8px 14px; font-size:13px;">Bekijk bio &rarr;</a>
            <a class="btn-pill-outline" href="${escapeHtml(m.linkedinUrl)}" target="_blank" rel="noopener noreferrer" style="padding:7px 12px; font-size:13px;">${linkedInGlyph()} LinkedIn</a>
          </div>
        </article>
      `)
      .join("");
  }

  document.getElementById("teamSearchInput")?.addEventListener("input", (e) => {
    query = e.target.value || "";
    renderGrid();
  });

  renderGrid();
  return { destroy() {} };
}

/**
 * Render an individual student or docent bio page (/team/:slug).
 */
export function renderTeamBioPage(mainEl, { params }) {
  const member = getTeamMemberBySlug(params && params.slug);

  if (!member) {
    mainEl.innerHTML = `
      <div class="section-block" style="margin-top:24px;">
        <div class="white-card">
          <div class="section-eyebrow">Team · SyntraPXL</div>
          <h1 class="display" style="font-size:36px; margin:6px 0 8px;">Profiel niet gevonden</h1>
          <p style="color:var(--color-basic-5); margin:0 0 16px;">
            Deze cursist- of teampagina bestaat niet. Bekijk hieronder alle leden van het p-doom.be team.
          </p>
          <a href="${withBase("/team")}" data-link class="btn-pill">Bekijk alle cursisten &amp; bio's</a>
        </div>
      </div>
    `;
    return { destroy() {} };
  }

  const { prev, next } = getAdjacentMembers(member.slug);
  const bioUrl = fullUrl(`/team/${encodeURIComponent(member.slug)}`);

  mainEl.innerHTML = `
    <div class="section-block" style="margin-top:20px;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:14px;">
        <a href="${withBase("/team")}" data-link class="btn-pill-outline">&larr; Alle cursisten &amp; docent</a>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${prev ? `<a href="${withBase("/team/" + encodeURIComponent(prev.slug))}" data-link class="chip-btn">&larr; ${escapeHtml(prev.name)}</a>` : ""}
          ${next ? `<a href="${withBase("/team/" + encodeURIComponent(next.slug))}" data-link class="chip-btn">${escapeHtml(next.name)} &rarr;</a>` : ""}
        </div>
      </div>

      <section class="bio-hero">
        <div class="bio-hero-inner">
          <div class="bio-avatar bio-avatar-lg" style="background:${escapeHtml(member.accent)};">${escapeHtml(member.initials)}</div>
          <div style="flex:1; min-width:0;">
            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
              <span class="credit-pill">${escapeHtml(member.role.toUpperCase())} · SYNTRA PXL</span>
              <span class="mono" style="font-size:12px; color:var(--color-tertiary);">/team/${escapeHtml(member.slug)}</span>
            </div>
            <h1 class="hero-headline" style="margin-top:10px;">${escapeHtml(member.name)}</h1>
            <p style="color:#FFFFFF; font-size:16.5px; font-weight:700; margin:6px 0 0;">${escapeHtml(member.focus)}</p>
            <p style="color:var(--color-tertiary); font-size:14px; margin:4px 0 0;">${escapeHtml(member.track)}</p>

            <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:18px;">
              <a class="btn-pill" href="${escapeHtml(member.linkedinUrl)}" target="_blank" rel="noopener noreferrer">
                ${linkedInGlyph()} Bekijk LinkedIn-profiel &#8599;
              </a>
              ${member.courseUrl ? `
                <a class="btn-white-ghost" href="${escapeHtml(member.courseUrl)}" target="_blank" rel="noopener noreferrer">Opleiding SyntraPXL &#8599;</a>
              ` : ""}
              <button id="bioCopyLinkBtn" type="button" class="btn-white-ghost">Kopieer bio-link</button>
            </div>
          </div>
        </div>
      </section>

      <div class="section-block two-col">
        <div class="white-card" style="display:flex; flex-direction:column; gap:16px;">
          <div>
            <div class="section-eyebrow">Profiel &amp; Achtergrond</div>
            <h2 class="display" style="font-size:28px; margin:4px 0 8px;">Over ${escapeHtml(member.name)}</h2>
            <p style="font-size:15px; color:var(--color-basic-5); line-height:1.65; margin:0;">
              ${escapeHtml(member.bio)}
            </p>
          </div>

          <div style="border-top:1px solid var(--color-basic-7); padding-top:16px;">
            <div class="section-eyebrow">Rol in p-doom.be</div>
            <h3 class="display" style="font-size:24px; margin:4px 0 10px;">Bijdrage aan het project</h3>
            <ul style="margin:0; padding-left:20px; color:var(--color-basic-5); font-size:14.5px; line-height:1.65;">
              ${member.contributions.map((c) => `<li style="margin-bottom:6px;">${escapeHtml(c)}</li>`).join("")}
            </ul>
          </div>

          <div style="margin-top:auto; padding-top:10px;">
            <a class="btn-pill-dark" href="${withBase(member.highlightRoute || "/")}" data-link>
              ${escapeHtml(member.highlightRouteLabel || "Bekijk op p-doom.be")} &rarr;
            </a>
          </div>
        </div>

        <div style="display:flex; flex-direction:column; gap:16px;">
          <div class="white-card">
            <div class="section-eyebrow">Technische Focus</div>
            <h3 class="display" style="font-size:24px; margin:4px 0 12px;">Vaardigheden &amp; Stack</h3>
            <div class="tag-row" style="gap:8px;">
              ${member.skills.map((s) => `<span class="tag muted" style="font-size:12.5px; padding:6px 12px;">${escapeHtml(s)}</span>`).join("")}
            </div>
          </div>

          <div class="gray-card">
            <div class="section-eyebrow">Opleiding &amp; Eigen Bio Bijwerken</div>
            <h3 class="display" style="font-size:22px; margin:4px 0 8px;">SyntraPXL · Full stack &amp; AI automation developer</h3>
            <p style="font-size:13.5px; color:var(--color-basic-5); line-height:1.55; margin:0 0 12px;">
              Dit profiel maakt deel uit van het gezamenlijke eindproject rond p-doom.be. Cursisten kunnen hun persoonlijke
              bio, projectlinks of directe LinkedIn-URL op elk moment bijwerken via een Pull Request in de repository.
            </p>
            <a class="btn-pill-outline" href="${SYNTRAPXL_COURSE_URL}" target="_blank" rel="noopener noreferrer">Meer over de opleiding &#8599;</a>
          </div>
        </div>
      </div>

      <section class="section-block">
        <div class="white-card">
          <div class="section-eyebrow">Klasgenoten &amp; Docent</div>
          <h3 class="display" style="font-size:24px; margin:4px 0 12px;">Spring meteen naar een andere bio</h3>
          <div class="tag-row" style="gap:8px;">
            ${TEAM_MEMBERS.map((m) => `
              <a class="chip-btn ${m.slug === member.slug ? "active" : ""}" href="${withBase("/team/" + encodeURIComponent(m.slug))}" data-link style="text-decoration:none;">
                ${escapeHtml(m.name)}${m.role === "Docent" ? " (Docent)" : ""}
              </a>
            `).join("")}
          </div>
        </div>
      </section>
    </div>
  `;

  document.getElementById("bioCopyLinkBtn")?.addEventListener("click", async () => {
    const ok = await copyTextToClipboard(bioUrl);
    showToast(ok ? "Bio-link gekopieerd naar klembord!" : bioUrl);
  });

  return { destroy() {} };
}
