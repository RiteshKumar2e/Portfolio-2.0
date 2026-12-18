// Run with: npm test   (node's built-in test runner, no extra dependency)
import assert from 'node:assert/strict';
import test from 'node:test';

import { classifyButton, classifyLink, projectIndex, resumeKind, sectionPage } from './classify.js';

const projects = projectIndex([
    { title: 'GURUKUL AI', repo: 'https://github.com/RiteshKumar2e/GURUKUL-AI', live: 'https://gurukul-ai.vercel.app' },
    { title: 'FormPilot', repo: 'https://github.com/RiteshKumar2e/Formpilot', live: '' },
]);
const host = 'riteshkr.info';

test('sections become virtual pages', () => {
    assert.deepEqual(sectionPage('projects'), { page: '/#projects', title: 'Projects' });
    assert.equal(sectionPage('<script>'), null);
});

test('résumé downloads are recognised with their kind', () => {
    const event = classifyLink({ href: 'https://riteshkr.info/Ritesh_Kumar_Resume_ML.pdf', text: 'Download PDF', host }, projects);
    assert.deepEqual(event, { type: 'resume_download', label: 'ML', target: '/Ritesh_Kumar_Resume_ML.pdf' });
    assert.equal(resumeKind('Résumé · SDE'), 'SDE');
});

test('project links are attributed to the project', () => {
    const live = classifyLink({ href: 'https://gurukul-ai.vercel.app/', text: 'Live demo ↗', host }, projects);
    assert.equal(live.type, 'project_click');
    assert.equal(live.label, 'GURUKUL AI');
    assert.equal(live.kind, 'live');
    const code = classifyLink({ href: 'https://github.com/RiteshKumar2e/Formpilot?tab=readme', text: 'Source', host }, projects);
    assert.equal(code.label, 'FormPilot');
    assert.equal(code.kind, 'code');
});

test('other outbound links keep host and path but never the query string', () => {
    const event = classifyLink({ href: 'https://www.linkedin.com/in/someone?trk=abc', text: ' in/someone ', host }, projects);
    assert.deepEqual(event, { type: 'link_click', label: 'in/someone', target: 'https://www.linkedin.com/in/someone' });
});

test('internal links and odd schemes are ignored; mailto is a contact', () => {
    assert.equal(classifyLink({ href: 'https://riteshkr.info/#work', text: 'Work', host }, projects), null);
    assert.equal(classifyLink({ href: 'javascript:void(0)', text: 'x', host }, projects), null);
    assert.deepEqual(classifyLink({ href: 'mailto:a@b.com', text: 'a@b.com', host }, projects), { type: 'contact', label: 'Email link' });
});

test('buttons: résumé screen, case studies, contact desk', () => {
    assert.deepEqual(classifyButton({ text: 'Résumé · ML', section: 'home' }), { type: 'resume_view', label: 'ML' });
    assert.deepEqual(
        classifyButton({ caseToggle: true, expanded: 'false', caseTitle: 'Spotting steel defects', text: 'How I did it' }),
        { type: 'case_open', label: 'Spotting steel defects' },
    );
    assert.equal(classifyButton({ caseToggle: true, expanded: 'true', caseTitle: 'x', text: 'Hide' }), null);
    assert.deepEqual(classifyButton({ text: '', ariaLabel: 'LinkedIn', section: 'contact' }), { type: 'contact', label: 'LinkedIn' });
    assert.equal(classifyButton({ text: 'Play', section: 'home' }), null);
});
