/* 鲸遇模块入口：独立游戏页 + 更多菜单 Tab + 桌面入口。 */
package io.github.hjdhnx.jingyu2027;

import com.fongmi.vodplus.module.ModuleEntry;
import com.fongmi.vodplus.module.ModuleEnvironment;
import com.fongmi.vodplus.module.ModulePage;
import com.fongmi.vodplus.module.ModuleTab;
import com.fongmi.vodplus.module.PageProvider;

import java.util.Collections;
import java.util.List;

public final class Jingyu2027Module implements ModuleEntry, PageProvider {
    private ModuleEnvironment env;

    @Override public void attach(ModuleEnvironment environment) {
        env = environment;
    }

    @Override public PageProvider pages() { return this; }

    @Override public String settingsRoute() { return "game"; }

    @Override public List<ModuleTab> tabs() {
        return Collections.singletonList(new ModuleTab(
                "game", "鲸遇", "game",
                "M2,14Q6,8 10,14T18,14Q20,11 22,14L22,18Q12,21 2,18Z"));
    }

    @Override public ModulePage create(String route, String instanceId) {
        return new GamePage(env);
    }
}
